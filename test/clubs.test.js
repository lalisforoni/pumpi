import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("clubes privados, convites revogáveis, check-ins únicos e isolamento de participantes", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated; create role anon; create schema auth;
  create table auth.users(id uuid primary key);
  create table public.sessions(user_id uuid,data jsonb);
  create function auth.uid() returns uuid language sql as $$select current_setting('tests.uid',true)::uuid$$;`);
    await db.exec(await readFile("supabase/clubs.sql", "utf8"));
    const users = Array.from({ length: 3 }, () => crypto.randomUUID());
    for (const uid of users)
      await db.query("insert into auth.users values ($1)", [uid]);
    await db.query(
      "insert into public.sessions values($1,jsonb_build_object('status','done','date',now(),'secret','private'))",
      [users[1]],
    );
    const as = async (n) =>
      db.query("select set_config('tests.uid',$1,false)", [users[n]]);
    const call = async (op, args = {}) =>
      (
        await db.query("select public.pumpi_club($1,$2::jsonb) as result", [
          op,
          JSON.stringify(args),
        ])
      ).rows[0].result;
    await db.exec("set role anon");
    await assert.rejects(call("list"));
    await db.exec("set role authenticated");
    await as(0);
    await assert.rejects(db.exec("select * from pumpi_clubs.challenges"));
    const c = await call("create", {
      title: "Grupo",
      days: 30,
      goal: 25,
      points: 2,
      nickname: "A",
      target: 4,
    });
    const club = c.id;
    await assert.rejects(call("checkin", { club }), /No workout/);
    const code = (await call("rotate", { club })).code;
    await as(1);
    await assert.rejects(
      call("join", { code: c.code, nickname: "X", target: 2 }),
    );
    const joined = await call("join", { code, nickname: "B", target: 5 });
    assert.equal(joined.code, null);
    await assert.rejects(call("close", { club }));
    await call("checkin", { club });
    const result = await call("checkin", { club });
    assert.equal(result.posts.length, 1);
    assert.equal(result.members.find((m) => m.mine).week, 1);
    assert(!JSON.stringify(result).includes("private"));
    const post = result.posts[0].id;
    await as(2);
    assert.deepEqual(await call("list"), []);
    await assert.rejects(call("view", { club }));
    await assert.rejects(call("like", { club, post }));
    await as(0);
    assert.equal((await call("like", { club, post })).posts[0].likes, 1);
    assert.equal(
      (await call("comment", { club, post, note: "Boa!" })).posts[0].comments[0]
        .note,
      "Boa!",
    );
    await as(1);
    await call("leave", { club });
    await assert.rejects(call("view", { club }));
    await as(0);
    assert.equal((await call("view", { club })).posts.length, 0);
    await call("close", { club });
    assert.deepEqual(await call("list"), []);
  } finally {
    await db.close();
  }
});
