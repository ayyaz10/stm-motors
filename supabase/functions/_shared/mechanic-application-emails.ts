import { escapeHtml, type ResendEmail } from "./marketplace.ts";

export type NotificationKind = "applicant" | "hr";
export const notificationApplicationFields =
  "first_name, last_name, email, phone, postcode, business_name, mechanic_type, years_experience, service_radius_miles, qualifications_summary, services_offered, work_types, submitted_at";

export interface NotificationApplication {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  postcode: string;
  business_name: string | null;
  mechanic_type: string;
  years_experience: number | null;
  service_radius_miles: number | null;
  qualifications_summary: string | null;
  services_offered: string[];
  work_types: string[];
  submitted_at: string;
}

const mechanicTypeLabels: Record<string, string> = {
  mobile_mechanic: "Mobile mechanic",
  garage_and_mobile: "Garage + mobile",
  garage_based: "Garage-based",
};

function brandedHtml(title: string, content: string) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#f4f8ff;color:#0b1730;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
    <tr><td align="center" style="padding:16px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:#fff;border:1px solid #d9e5fb;border-radius:16px;">
        <tr><td bgcolor="#1c69d4" style="padding:24px;color:#fff;border-radius:15px 15px 0 0;">
          <p style="margin:0 0 8px;">STM Motors</p>
          <h1 style="margin:0;font-size:24px;line-height:1.3;">${
    escapeHtml(title)
  }</h1>
        </td></tr>
        <tr><td style="padding:24px;font-size:16px;line-height:1.6;overflow-wrap:anywhere;">${content}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function buildMechanicApplicationEmail(
  kind: NotificationKind,
  application: NotificationApplication,
  from: string,
): ResendEmail {
  if (kind === "applicant") {
    const firstName = application.first_name.trim();
    const paragraphs = [
      firstName ? `Hi ${firstName},` : "Hi,",
      "Thank you for applying to join STM Motors.",
      "We've received your mechanic application, and our team will review the information you've provided.",
      "If your experience and availability match our current requirements, we'll contact you about the next steps.",
      "There's nothing else you need to do at this stage.",
    ];
    return {
      from,
      to: [application.email],
      subject: "STM Motors — Mechanic Application Received",
      html: brandedHtml(
        "Mechanic Application Received",
        paragraphs.map((line) => `<p>${escapeHtml(line)}</p>`).join("") +
          "<p>Kind regards,<br>STM Motors Team</p>",
      ),
      text: [...paragraphs, "Kind regards,\nSTM Motors Team"].join("\n\n"),
    };
  }

  const name = [application.first_name, application.last_name]
    .join(" ").replace(/\s+/g, " ").trim();
  const intro =
    "A new mechanic application has been received through STM Motors.";
  const staffUrl = "https://staff.stmmotors.com/ops/mechanic-applications";
  const fields: Array<[string, string | null | undefined]> = [
    ["Name", name],
    ["Email", application.email],
    ["Phone", application.phone],
    ["Postcode", application.postcode],
    ["Business", application.business_name],
    ["Mechanic type", mechanicTypeLabels[application.mechanic_type]],
    ["Years of experience", application.years_experience?.toString()],
    [
      "Service radius",
      application.service_radius_miles == null
        ? null
        : `${application.service_radius_miles} miles`,
    ],
    ["Qualifications", application.qualifications_summary],
    [
      "Services",
      application.services_offered.map((value) => value.replaceAll("_", " "))
        .join(", "),
    ],
    [
      "Work types",
      application.work_types.map((value) => value.replaceAll("_", " ")).join(
        ", ",
      ),
    ],
    ["Submitted (UTC)", new Date(application.submitted_at).toISOString()],
  ];
  const suppliedFields = fields.filter(
    (field): field is [string, string] => Boolean(field[1]?.trim()),
  );
  return {
    from,
    to: ["hr@stmmotors.com"],
    reply_to: application.email,
    subject: `New Mechanic Application — ${name}`,
    html: brandedHtml(
      "New Mechanic Application",
      `<p>${intro}</p><dl>${
        suppliedFields.map(([label, value]) =>
          `<dt><strong>${
            escapeHtml(label)
          }</strong></dt><dd style="margin:0 0 10px;white-space:pre-wrap;">${
            escapeHtml(value)
          }</dd>`
        ).join("")
      }</dl><p><a style="color:#1557ad;" href="${staffUrl}">Review applications in the staff portal</a></p>`,
    ),
    text: [
      intro,
      ...suppliedFields.map(([label, value]) => `${label}: ${value}`),
      "",
      `Review applications in the staff portal: ${staffUrl}`,
    ].join("\n"),
  };
}
