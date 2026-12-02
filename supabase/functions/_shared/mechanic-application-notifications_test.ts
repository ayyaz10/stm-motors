import assert from "node:assert/strict";
import { createClient } from "npm:@supabase/supabase-js@2.100.0";
import { createSubmissionHandler } from "../submit-mechanic-application/handler.ts";
import { createNotificationHandler } from "../send-mechanic-application-notifications/handler.ts";
import { buildMechanicApplicationEmail } from "./mechanic-application-emails.ts";
import { attemptMechanicNotification } from "./mechanic-application-notifications.ts";

const id = "11111111-1111-4111-8111-111111111111";
const config = {
  workerSecret: "fixture-worker",
  apiKey: "fixture-key",
  from: "STM Motors <sender@example.test>",
};
const application = {
  id,
  first_name: "Ava <img>",
  last_name: "O'Neil",
  email: "applicant@example.test",
  phone: "07000000000",
  postcode: "AB12 3CD",
  business_name: null,
  mechanic_type: "mobile_mechanic",
  years_experience: 0,
  service_radius_miles: 10,
  qualifications_summary: "NVQ & <script>",
  services_offered: ["oil_change"],
  work_types: ["mobile_repair"],
  submitted_at: "2026-12-01T08:00:00Z",
};
const form = {
  applicationId: id,
  firstName: "Ava",
  lastName: "O'Neil",
  email: application.email,
  phone: application.phone,
  postcode: application.postcode,
  mechanicType: application.mechanic_type,
  yearsExperience: 0,
  serviceRadiusMiles: 10,
  insuranceHeld: ["public_liability"],
  servicesOffered: application.services_offered,
  workTypes: application.work_types,
  hasDiagnosticTools: true,
  hasServiceVan: false,
  referralSource: "google_search",
  captchaToken: "fixture-token",
};

function fakeDb(fetcher: (request: Request) => Response | Promise<Response>) {
  return createClient("https://fixture.example.test", "fixture-db-key", {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: (input, init) =>
        Promise.resolve(fetcher(new Request(input, init))),
    },
  });
}

function submit(body = form) {
  return new Request("https://fixture.example.test/submit", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

function runWorker(secret = config.workerSecret) {
  return new Request("https://fixture.example.test/worker", {
    method: "POST",
    headers: { "x-notification-worker-secret": secret },
  });
}

Deno.test("applicant and HR use safe, personalised HTML and readable text", () => {
  const applicant = buildMechanicApplicationEmail(
    "applicant",
    application,
    config.from,
  );
  assert.deepEqual(applicant.to, [application.email]);
  assert.equal(applicant.subject, "STM Motors — Mechanic Application Received");
  assert.match(applicant.html, /Hi Ava &lt;img&gt;,/);
  assert.doesNotMatch(applicant.html, /<img>/);
  assert.match(
    applicant.text,
    /There's nothing else you need to do at this stage/,
  );
  assert.ok(!applicant.text.includes(id));
  assert.match(
    buildMechanicApplicationEmail("applicant", {
      ...application,
      first_name: "",
    }, config.from).text,
    /^Hi,\n/,
  );

  const hr = buildMechanicApplicationEmail("hr", application, config.from);
  assert.deepEqual(hr.to, ["hr@stmmotors.com"]);
  assert.equal(hr.reply_to, application.email);
  assert.equal(hr.subject, "New Mechanic Application — Ava <img> O'Neil");
  assert.match(hr.html, /NVQ &amp; &lt;script&gt;/);
  assert.doesNotMatch(hr.html, /<(img|script)>/);
  assert.match(hr.text, /Years of experience: 0/);
  assert.match(hr.text, /Services: oil change/);
  assert.match(hr.text, /Submitted \(UTC\): 2026-12-01/);
  assert.match(
    hr.text,
    /https:\/\/staff\.stmmotors\.com\/ops\/mechanic-applications/,
  );
  assert.doesNotMatch(hr.text, /Business:|Availability:|referral/i);
});

Deno.test("submission checks validation and CAPTCHA before inserting and returns a duplicate without reinserting", async () => {
  let stored = false;
  let captchaChecks = 0;
  let inserts = 0;
  const db = fakeDb((request) => {
    assert.match(request.url, /\/rest\/v1\/mechanic_applications/);
    if (request.method !== "HEAD") {
      assert.equal(
        new URL(request.url).searchParams.get("select"),
        "id,first_name,last_name,email,postcode,mechanic_type",
      );
    }
    if (request.method === "HEAD") {
      return new Response(null, { headers: { "Content-Range": "*/0" } });
    }
    if (request.method === "GET") {
      return Response.json(stored ? [application] : []);
    }
    assert.equal(request.method, "POST");
    inserts++;
    stored = true;
    return Response.json(application, { status: 201 });
  });
  const handler = createSubmissionHandler(db, ({ token }) => {
    captchaChecks++;
    if (token !== form.captchaToken) {
      throw new Error("Spam protection rejected the token.");
    }
    return Promise.resolve();
  }, "fixture-captcha");

  assert.equal(
    (await handler(submit({ ...form, email: "not-an-email" }))).status,
    400,
  );
  assert.equal(
    (await handler(submit({ ...form, email: "one,two@example.test" }))).status,
    400,
  );
  assert.equal(
    (await handler(submit({ ...form, captchaToken: "invalid" }))).status,
    400,
  );
  assert.equal(inserts, 0);
  const success = await handler(submit());
  assert.equal(success.status, 201);
  assert.equal((await success.json()).application.id, id);
  assert.equal((await handler(submit())).status, 200);
  assert.equal(
    (await handler(submit({ ...form, email: "different@example.test" })))
      .status,
    409,
  );
  assert.equal(inserts, 1);
  assert.equal(captchaChecks, 2);
});

Deno.test("a database rejection is reported as failure, while an insert race resolves to the existing application", async () => {
  for (const conflict of [false, true]) {
    let attemptedInsert = false;
    const db = fakeDb((request) => {
      if (request.method === "HEAD") {
        return new Response(null, { headers: { "Content-Range": "*/0" } });
      }
      if (request.method === "GET") {
        return Response.json(conflict && attemptedInsert ? [application] : []);
      }
      assert.equal(request.method, "POST");
      attemptedInsert = true;
      return Response.json({ code: conflict ? "23505" : "XX000" }, {
        status: conflict ? 409 : 500,
      });
    });
    const handler = createSubmissionHandler(
      db,
      () => Promise.resolve(),
      "fixture-captcha",
    );
    const response = await handler(submit());
    assert.equal(response.status, conflict ? 200 : 500);
    assert.equal(Boolean((await response.json()).application), conflict);
  }
});

Deno.test("Resend transport sends distinct deterministic idempotency keys and only records provider acceptance", async () => {
  const originalFetch = globalThis.fetch;
  const requests: { key: string | null; to: string[] }[] = [];
  try {
    globalThis.fetch = async (input, init) => {
      assert.equal(input, "https://api.resend.com/emails");
      assert.equal(init?.method, "POST");
      assert.equal(
        new Headers(init?.headers).get("Authorization"),
        "Bearer fixture-key",
      );
      assert.ok(init?.signal);
      const { to } = JSON.parse(String(init?.body));
      requests.push({
        key: new Headers(init?.headers).get("Idempotency-Key"),
        to,
      });
      if (requests.length === 1) {
        throw new DOMException("Timeout after request", "TimeoutError");
      }
      await Promise.resolve();
      return Response.json({ id: "fixture-provider-id" });
    };

    const job = { application_id: id, kind: "applicant", attempts: 1 } as const;
    const timeout = await attemptMechanicNotification(job, application, config);
    assert.equal(timeout.status, "pending");
    assert.equal(timeout.last_error, "resend_timeout");
    const retry = await attemptMechanicNotification(
      { ...job, attempts: 2 },
      application,
      config,
    );
    assert.equal(retry.status, "accepted");
    assert.equal(retry.provider_id, "fixture-provider-id");
    await attemptMechanicNotification(
      { ...job, kind: "hr" },
      application,
      config,
    );
    assert.deepEqual(requests, [
      { key: `mechanic-application/${id}/applicant`, to: [application.email] },
      { key: `mechanic-application/${id}/applicant`, to: [application.email] },
      { key: `mechanic-application/${id}/hr`, to: ["hr@stmmotors.com"] },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("worker authenticates, leaves unconfigured jobs untouched, and retries each recipient independently", async () => {
  for (const failingKind of ["applicant", "hr"] as const) {
    const jobs = [
      { application_id: id, kind: "applicant", attempts: 1 },
      { application_id: id, kind: "hr", attempts: 1 },
    ];
    const patches: {
      kind: string;
      status: string;
      last_error: string | null;
    }[] = [];
    let claims = 0;
    const db = fakeDb(async (request) => {
      const url = new URL(request.url);
      if (
        url.pathname.endsWith("/rpc/claim_mechanic_application_notifications")
      ) {
        claims++;
        return Response.json(claims === 1 ? jobs : []);
      }
      if (request.method === "GET") return Response.json([application]);
      assert.equal(request.method, "PATCH");
      assert.equal(url.searchParams.get("attempts"), "eq.1");
      assert.equal(url.searchParams.get("status"), "eq.pending");
      patches.push({
        kind: url.searchParams.get("kind")!,
        ...await request.json(),
      });
      return new Response(null, { status: 204 });
    });
    const send: typeof attemptMechanicNotification = (job, record, settings) =>
      attemptMechanicNotification(job, record, settings, () =>
        Promise.resolve(
          job.kind === failingKind
            ? new Response("provider rejected this attempt", { status: 503 })
            : Response.json({ id: "fixture-accepted" }),
        ));
    const handler = createNotificationHandler(db, config, send);
    assert.equal((await handler(runWorker("wrong-secret"))).status, 401);
    assert.equal(
      (await createNotificationHandler(db, { ...config, apiKey: "" })(
        runWorker(),
      )).status,
      503,
    );
    assert.equal(
      (await createNotificationHandler(db, { ...config, from: "" })(
        runWorker(),
      )).status,
      503,
    );
    assert.equal(claims, 0);
    assert.equal((await handler(runWorker())).status, 204);
    assert.equal((await handler(runWorker())).status, 204);
    assert.deepEqual(
      patches.map(({ kind, status, last_error }) => [kind, status, last_error]),
      [
        [
          "eq.applicant",
          failingKind === "applicant" ? "pending" : "accepted",
          failingKind === "applicant" ? "resend_http_503" : null,
        ],
        [
          "eq.hr",
          failingKind === "hr" ? "pending" : "accepted",
          failingKind === "hr" ? "resend_http_503" : null,
        ],
      ],
    );
  }
});

Deno.test("permanent provider rejection and exhausted retries are recorded as failed", async () => {
  for (const [status, attempts] of [[422, 1], [429, 8]]) {
    const result = await attemptMechanicNotification(
      { application_id: id, kind: "hr", attempts },
      application,
      config,
      () => Promise.resolve(new Response("provider response", { status })),
    );
    assert.deepEqual(result, {
      status: "failed",
      last_error: `resend_http_${status}`,
    });
  }
});
