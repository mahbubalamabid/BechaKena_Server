import nodemailer from "nodemailer";

let cachedTransporter = null;

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!user || !pass) {
    return null;
  }

  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  return cachedTransporter;
}

export async function sendEmail({ to, subject, html, text }) {
  if (!to) return { sent: false, skipped: true };

  const from =
    process.env.EMAIL_FROM ||
    (process.env.SMTP_USER
      ? `BechaKena.com <${process.env.SMTP_USER}>`
      : "BechaKena.com <no-reply@bechakena.com>");

  // Support Resend HTTP API if configured
  if (process.env.RESEND_API_KEY) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          html,
          text,
        }),
      });
      if (!response.ok) {
        const body = await response.text().catch(() => "");
        console.warn("Resend email error:", response.status, body);
        return { sent: false, error: body };
      }
      return { sent: true, provider: "resend" };
    } catch (err) {
      console.warn("Resend email failed:", err.message);
      return { sent: false, error: err.message };
    }
  }

  const transporter = getTransporter();
  if (!transporter) {
    console.info(
      `[EmailService Dev Fallback] To: ${to} | Subject: ${subject}`
    );
    return { sent: false, skipped: true, reason: "SMTP credentials not configured" };
  }

  try {
    await transporter.sendMail({ from, to, subject, html, text });
    return { sent: true, provider: "smtp" };
  } catch (err) {
    console.warn("SMTP email delivery failed:", err.message);
    return { sent: false, error: err.message };
  }
}

export async function sendOrderConfirmationEmail({
  to,
  buyerName,
  orderId,
  listingTitle,
  amount,
}) {
  return sendEmail({
    to,
    subject: `Order Confirmed #${String(orderId).slice(-6).toUpperCase()} — BechaKena.com`,
    text: `Hi ${buyerName || "Buyer"}, your order for "${listingTitle}" (৳${amount}) is confirmed.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">
        <h2 style="color:#0f766e;margin:0 0 12px;">BechaKena.com — Order Confirmed</h2>
        <p>Hi ${buyerName || "there"},</p>
        <p>Thank you for your purchase! Your order has been confirmed and the seller has been notified to ship your item.</p>
        <div style="background:#f8fafc;padding:16px;border-radius:8px;margin:16px 0;">
          <p style="margin:4px 0;"><strong>Order ID:</strong> ${orderId}</p>
          <p style="margin:4px 0;"><strong>Item:</strong> ${listingTitle}</p>
          <p style="margin:4px 0;"><strong>Amount Paid:</strong> ৳${amount}</p>
        </div>
        <p style="color:#64748b;font-size:13px;">You can track your order timeline anytime from your BechaKena Buyer Dashboard.</p>
      </div>
    `,
  });
}

export async function sendSellerNewOrderEmail({
  to,
  sellerName,
  orderId,
  listingTitle,
  amount,
}) {
  return sendEmail({
    to,
    subject: `New Paid Order Received #${String(orderId).slice(-6).toUpperCase()} — BechaKena.com`,
    text: `Hi ${sellerName || "Seller"}, you received a paid order for "${listingTitle}" (৳${amount}).`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">
        <h2 style="color:#0f766e;margin:0 0 12px;">New Order on BechaKena.com</h2>
        <p>Hi ${sellerName || "Seller"},</p>
        <p>Great news! A buyer has completed payment for your listing:</p>
        <div style="background:#f8fafc;padding:16px;border-radius:8px;margin:16px 0;">
          <p style="margin:4px 0;"><strong>Order ID:</strong> ${orderId}</p>
          <p style="margin:4px 0;"><strong>Listing:</strong> ${listingTitle}</p>
          <p style="margin:4px 0;"><strong>Amount:</strong> ৳${amount}</p>
        </div>
        <p style="color:#64748b;font-size:13px;">Please ship the item and mark it as shipped in your Seller Dashboard.</p>
      </div>
    `,
  });
}

export async function sendListingDecisionEmail({
  to,
  sellerName,
  listingTitle,
  status,
}) {
  const approved = status === "approved";
  return sendEmail({
    to,
    subject: `Listing ${approved ? "Approved" : "Rejected"}: ${listingTitle} — BechaKena.com`,
    text: `Hi ${sellerName || "Seller"}, your listing "${listingTitle}" has been ${status}.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">
        <h2 style="color:${approved ? "#0f766e" : "#dc2626"};margin:0 0 12px;">
          Listing ${approved ? "Approved & Live" : "Not Approved"}
        </h2>
        <p>Hi ${sellerName || "Seller"},</p>
        <p>Your listing <strong>${listingTitle}</strong> has been reviewed by the BechaKena moderation team and marked as <strong>${status}</strong>.</p>
      </div>
    `,
  });
}

export async function sendSellerApplicationDecisionEmail({
  to,
  userName,
  businessName,
  status,
}) {
  const approved = status === "approved";
  return sendEmail({
    to,
    subject: `Seller Application ${approved ? "Approved" : "Update"} — BechaKena.com`,
    text: `Hi ${userName || "User"}, your seller application for "${businessName}" has been ${status}.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">
        <h2 style="color:${approved ? "#0f766e" : "#dc2626"};margin:0 0 12px;">
          Seller Application ${approved ? "Approved!" : "Decision"}
        </h2>
        <p>Hi ${userName || "there"},</p>
        <p>Your application for <strong>${businessName}</strong> has been <strong>${status}</strong>.</p>
        <p>${approved ? "You can now create listings and manage sales from your Seller Dashboard." : "You can review the status in your dashboard."}</p>
      </div>
    `,
  });
}
