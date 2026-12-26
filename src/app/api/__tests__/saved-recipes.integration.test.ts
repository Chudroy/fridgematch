import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db, ensureDbReady } from "@/db";
import { savedRecipes } from "@/db/schema";
import * as sessionModule from "@/lib/session";
import {
  DELETE as deleteSavedByQuery,
  GET as getSaved,
  POST as postSaved,
} from "@/app/api/recipes/saved/route";
import { DELETE as deleteSavedById } from "@/app/api/recipes/saved/[id]/route";
import { createAuthenticatedTestUser } from "./test-helpers";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Saved Recipes API integration", () => {
  it("requires authentication for GET, POST, and DELETE endpoints", async () => {
    const getRes = await getSaved(
      new Request("http://localhost:3000/api/recipes/saved")
    );
    expect(getRes.status).toBe(401);
    expect((await getRes.json()).error.code).toBe("UNAUTHORIZED");

    const postRes = await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(postRes.status).toBe(401);
    expect((await postRes.json()).error.code).toBe("UNAUTHORIZED");

    const delQueryRes = await deleteSavedByQuery(
      new Request("http://localhost:3000/api/recipes/saved?id=abc", {
        method: "DELETE",
      })
    );
    expect(delQueryRes.status).toBe(401);
    expect((await delQueryRes.json()).error.code).toBe("UNAUTHORIZED");

    const delIdRes = await deleteSavedById(
      new Request("http://localhost:3000/api/recipes/saved/abc", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "abc" }) }
    );
    expect(delIdRes.status).toBe(401);
    expect((await delIdRes.json()).error.code).toBe("UNAUTHORIZED");
  });

  it("rejects malformed JSON and non-http(s) recipe URLs with 400 without persisting rows", async () => {
    const { cookieHeader } = await createAuthenticatedTestUser("saved-invalid");

    const badJson = await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookieHeader },
        body: "not-json",
      })
    );
    expect(badJson.status).toBe(400);
    expect((await badJson.json()).error.code).toBe("BAD_REQUEST");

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
    expect((await badScheme.json()).error.code).toBe("VALIDATION_ERROR");

    const listRes = await getSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        headers: { cookie: cookieHeader },
      })
    );
    expect(listRes.status).toBe(200);
    expect((await listRes.json()).recipes).toEqual([]);
  });

  it("creates, lists with persisted fields, and prevents per-user sequential and concurrent duplicates (409)", async () => {
    const { cookieHeader } = await createAuthenticatedTestUser("saved-crud");
    const recipeUrl = `https://example.com/recipes/${crypto.randomUUID()}`;
    const payload = {
      recipeUrl,
      title: "Roasted Garlic Chickpeas",
      sourceDomain: "example.com",
      rating: 4.8,
      cookTime: "20 mins",
      matchedIngredients: ["chickpeas", "garlic"],
      missingIngredients: ["paprika"],
    };

    const createRes = await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookieHeader },
        body: JSON.stringify(payload),
      })
    );
    const createdBody = (await createRes.json()) as {
      recipe: { id: string } & typeof payload;
    };
    expect(createRes.status).toBe(201);
    expect(createdBody.recipe).toMatchObject(payload);
    const savedId = createdBody.recipe.id;

    // Duplicate -> 409 Conflict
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

    // Concurrent duplicate insert -> align both requests after auth so both pass
    // the pre-check SELECT and the second hits the real Postgres 23505 unique index.
    const realGetSessionUser = sessionModule.getSessionUser;
    let arrived = 0;
    let releaseBarrier!: () => void;
    const barrier = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });
    const sessionSpy = vi
      .spyOn(sessionModule, "getSessionUser")
      .mockImplementation(async (hdrs) => {
        const user = await realGetSessionUser(hdrs);
        arrived += 1;
        if (arrived === 2) {
          releaseBarrier();
        }
        await barrier;
        return user;
      });

    const raceUrl = `https://example.com/recipes/${crypto.randomUUID()}`;
    const raceBody = JSON.stringify({
      recipeUrl: raceUrl,
      title: "Race Chickpeas",
      sourceDomain: "example.com",
    });
    const raceResults = await Promise.all([
      postSaved(
        new Request("http://localhost:3000/api/recipes/saved", {
          method: "POST",
          headers: { "content-type": "application/json", cookie: cookieHeader },
          body: raceBody,
        })
      ),
      postSaved(
        new Request("http://localhost:3000/api/recipes/saved", {
          method: "POST",
          headers: { "content-type": "application/json", cookie: cookieHeader },
          body: raceBody,
        })
      ),
    ]);
    sessionSpy.mockRestore();

    expect(raceResults.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);
    const conflictRes = raceResults.find((r) => r.status === 409);
    expect((await conflictRes?.json()).error.code).toBe("CONFLICT");

    // List includes full persisted fields and only one row per URL
    const listRes = await getSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        headers: { cookie: cookieHeader },
      })
    );
    const listBody = (await listRes.json()) as {
      recipes: Array<{ id: string; recipeUrl: string } & typeof payload>;
    };
    expect(listRes.status).toBe(200);
    expect(listBody.recipes.find((r) => r.id === savedId)).toMatchObject(
      payload
    );
    expect(
      listBody.recipes.filter((r) => r.recipeUrl === raceUrl)
    ).toHaveLength(1);
  });

  it("deletes saved recipes via [id], ?id=, and ?recipeUrl= and validates missing params", async () => {
    const { cookieHeader } = await createAuthenticatedTestUser("saved-delete");
    const recipeUrl = `https://example.com/recipes/${crypto.randomUUID()}`;
    const createRes = await postSaved(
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
    const savedId = ((await createRes.json()) as { recipe: { id: string } })
      .recipe.id;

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

    // Create and delete via ?id= query parameter -> 200, then 404
    const urlByQueryId = `https://example.com/recipes/${crypto.randomUUID()}`;
    const createByIdRes = await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookieHeader },
        body: JSON.stringify({
          recipeUrl: urlByQueryId,
          title: "Lemon Lentil Soup",
          sourceDomain: "example.com",
        }),
      })
    );
    const id2 = ((await createByIdRes.json()) as { recipe: { id: string } })
      .recipe.id;

    const delByQueryId = await deleteSavedByQuery(
      new Request(
        `http://localhost:3000/api/recipes/saved?id=${encodeURIComponent(id2)}`,
        {
          method: "DELETE",
          headers: { cookie: cookieHeader },
        }
      )
    );
    expect(delByQueryId.status).toBe(200);
    expect(await delByQueryId.json()).toEqual({ deleted: true, id: id2 });

    const delMissingId = await deleteSavedByQuery(
      new Request(
        `http://localhost:3000/api/recipes/saved?id=${encodeURIComponent(id2)}`,
        {
          method: "DELETE",
          headers: { cookie: cookieHeader },
        }
      )
    );
    expect(delMissingId.status).toBe(404);

    // Create and delete via ?recipeUrl= query parameter -> 200, then 404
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

  it("isolates saved recipes strictly per user and allows two users to save the same URL", async () => {
    const userA = await createAuthenticatedTestUser("owner-a");
    const userB = await createAuthenticatedTestUser("owner-b");
    const sharedUrl = `https://example.com/recipes/${crypto.randomUUID()}`;

    const createARes = await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: userA.cookieHeader,
        },
        body: JSON.stringify({
          recipeUrl: sharedUrl,
          title: "User A Recipe",
          sourceDomain: "example.com",
        }),
      })
    );
    expect(createARes.status).toBe(201);
    const userARecipeId = (
      (await createARes.json()) as { recipe: { id: string } }
    ).recipe.id;

    // User B cannot see User A's saved recipe
    const listB = await getSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        headers: { cookie: userB.cookieHeader },
      })
    );
    expect(listB.status).toBe(200);
    expect((await listB.json()).recipes).toEqual([]);

    // User B cannot delete User A's recipe through any delete endpoint
    const delByIdAttempt = await deleteSavedById(
      new Request(`http://localhost:3000/api/recipes/saved/${userARecipeId}`, {
        method: "DELETE",
        headers: { cookie: userB.cookieHeader },
      }),
      { params: Promise.resolve({ id: userARecipeId }) }
    );
    expect(delByIdAttempt.status).toBe(404);

    const delByQueryIdAttempt = await deleteSavedByQuery(
      new Request(
        `http://localhost:3000/api/recipes/saved?id=${encodeURIComponent(userARecipeId)}`,
        {
          method: "DELETE",
          headers: { cookie: userB.cookieHeader },
        }
      )
    );
    expect(delByQueryIdAttempt.status).toBe(404);

    const delByUrlAttempt = await deleteSavedByQuery(
      new Request(
        `http://localhost:3000/api/recipes/saved?recipeUrl=${encodeURIComponent(sharedUrl)}`,
        {
          method: "DELETE",
          headers: { cookie: userB.cookieHeader },
        }
      )
    );
    expect(delByUrlAttempt.status).toBe(404);

    // User A's recipe remains intact
    const listA = await getSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        headers: { cookie: userA.cookieHeader },
      })
    );
    const listABody = (await listA.json()) as {
      recipes: Array<{ id: string }>;
    };
    expect(listABody.recipes.map((r) => r.id)).toEqual([userARecipeId]);

    // User B can independently save the exact same URL
    const createBRes = await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: userB.cookieHeader,
        },
        body: JSON.stringify({
          recipeUrl: sharedUrl,
          title: "User B Recipe",
          sourceDomain: "example.com",
        }),
      })
    );
    expect(createBRes.status).toBe(201);
  });

  it("enforces the 200-recipe cap per user with 400", async () => {
    await ensureDbReady();
    const user = await createAuthenticatedTestUser("saved-cap");
    const prefix = crypto.randomUUID().slice(0, 8);

    const rows = Array.from({ length: 200 }, (_, i) => ({
      id: crypto.randomUUID(),
      userId: user.userId,
      recipeUrl: `https://example.com/cap/${prefix}/${i}`,
      title: `Recipe ${i}`,
      sourceDomain: "example.com",
      rating: null,
      cookTime: null,
      matchedIngredients: ["eggs"],
      missingIngredients: [],
    }));
    await db.insert(savedRecipes).values(rows);

    const res = await postSaved(
      new Request("http://localhost:3000/api/recipes/saved", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "accept-language": "es-ES,es;q=0.9",
          cookie: user.cookieHeader,
        },
        body: JSON.stringify({
          recipeUrl: `https://example.com/cap/${prefix}/overflow`,
          title: "Overflow Recipe",
          sourceDomain: "example.com",
        }),
      })
    );
    const body = (await res.json()) as {
      error: { code: string; message: string };
    };
    expect(res.status).toBe(400);
    expect(body.error.code).toBe("BAD_REQUEST");
    expect(body.error.message).toContain("200");
  });
});
