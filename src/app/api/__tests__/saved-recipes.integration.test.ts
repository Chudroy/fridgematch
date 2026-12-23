import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  DELETE as deleteSavedByQuery,
  GET as getSaved,
  POST as postSaved,
} from "@/app/api/recipes/saved/route";
import { DELETE as deleteSavedById } from "@/app/api/recipes/saved/[id]/route";
import { createAuthenticatedTestUser } from "./test-helpers";

describe("Saved Recipes API integration", () => {
  it("requires authentication for GET, POST, and DELETE", async () => {
    const getRes = await getSaved(
      new Request("http://localhost:3000/api/recipes/saved")
    );
    expect(getRes.status).toBe(401);

    const postRes = await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(postRes.status).toBe(401);

    const delQueryRes = await deleteSavedByQuery(
      new Request("http://localhost:3000/api/recipes/saved?id=abc", {
        method: "DELETE",
      })
    );
    expect(delQueryRes.status).toBe(401);

    const delIdRes = await deleteSavedById(
      new Request("http://localhost:3000/api/recipes/saved/abc", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "abc" }) }
    );
    expect(delIdRes.status).toBe(401);
  });

  it("supports creating, listing, preventing duplicates, and deleting saved recipes", async () => {
    const { cookieHeader } = await createAuthenticatedTestUser("saved");
    const recipeUrl = `https://example.com/recipes/${crypto.randomUUID()}`;

    // Invalid JSON -> 400
    const badJson = await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookieHeader },
        body: "not-json",
      })
    );
    expect(badJson.status).toBe(400);

    // Reject non-http(s) URL schemes (XSS / open-redirect guard) -> 400
    const badScheme = await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookieHeader },
        body: JSON.stringify({
          recipeUrl: "javascript:alert(1)",
          title: "Malicious Recipe",
          sourceDomain: "example.com",
        }),
      })
    );
    expect(badScheme.status).toBe(400);

    // Create -> 201
    const createRes = await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookieHeader },
        body: JSON.stringify({
          recipeUrl,
          title: "Roasted Garlic Chickpeas",
          sourceDomain: "example.com",
          rating: 4.8,
          cookTime: "20 mins",
          matchedIngredients: ["chickpeas", "garlic"],
          missingIngredients: ["paprika"],
        }),
      })
    );
    const createdBody = await createRes.json();
    expect(createRes.status).toBe(201);
    expect(createdBody.recipe.recipeUrl).toBe(recipeUrl);
    const savedId: string = createdBody.recipe.id;

    // Duplicate -> 409
    const dupRes = await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookieHeader },
        body: JSON.stringify({
          recipeUrl,
          title: "Roasted Garlic Chickpeas",
          sourceDomain: "example.com",
        }),
      })
    );
    expect(dupRes.status).toBe(409);

    // List includes the newly saved recipe
    const listRes = await getSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        headers: { cookie: cookieHeader },
      })
    );
    const listBody = await listRes.json();
    expect(listRes.status).toBe(200);
    expect(
      listBody.recipes.some((r: { id: string }) => r.id === savedId)
    ).toBe(true);

    // Delete via [id] route -> 200, then 404 on repeat
    const delById = await deleteSavedById(
      new Request(`http://localhost:3000/api/recipes/saved/${savedId}`, {
        method: "DELETE",
        headers: { cookie: cookieHeader },
      }),
      { params: Promise.resolve({ id: savedId }) }
    );
    expect(delById.status).toBe(200);
    expect(await delById.json()).toEqual({ deleted: true, id: savedId });

    const delAgain = await deleteSavedById(
      new Request(`http://localhost:3000/api/recipes/saved/${savedId}`, {
        method: "DELETE",
        headers: { cookie: cookieHeader },
      }),
      { params: Promise.resolve({ id: savedId }) }
    );
    expect(delAgain.status).toBe(404);

    // Missing query parameter on DELETE /api/recipes/saved -> 400
    const missingParam = await deleteSavedByQuery(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "DELETE",
        headers: { cookie: cookieHeader },
      })
    );
    expect(missingParam.status).toBe(400);

    // Create another recipe and delete via recipeUrl query parameter
    const url2 = `https://example.com/recipes/${crypto.randomUUID()}`;
    await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookieHeader },
        body: JSON.stringify({
          recipeUrl: url2,
          title: "Quick Soup",
          sourceDomain: "example.com",
        }),
      })
    );

    const delByUrl = await deleteSavedByQuery(
      new Request(
        `http://localhost:3000/api/recipes/saved?recipeUrl=${encodeURIComponent(url2)}`,
        {
          method: "DELETE",
          headers: { cookie: cookieHeader },
        }
      )
    );
    expect(delByUrl.status).toBe(200);

    const delMissingUrl = await deleteSavedByQuery(
      new Request(
        `http://localhost:3000/api/recipes/saved?recipeUrl=${encodeURIComponent(url2)}`,
        {
          method: "DELETE",
          headers: { cookie: cookieHeader },
        }
      )
    );
    expect(delMissingUrl.status).toBe(404);
  });
});
