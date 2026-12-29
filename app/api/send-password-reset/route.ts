import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import {
  getServiceAccountAccessToken,
  hasPasswordResetMailerCredentials,
} from "@/lib/google-service-account";

export const runtime = "nodejs";

const ALLOWED_ORIGINS = new Set([
  "http://localhost:3000",
  "http://localhost:3001",
  "https://nickstimelineapp.com",
  "https://www.nickstimelineapp.com",
]);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getRequestOrigin = (request: NextRequest): string => {
  const origin = request.headers.get("origin") || request.nextUrl.origin;
  if (ALLOWED_ORIGINS.has(origin)) {
    return origin;
  }
  return "https://nickstimelineapp.com";
};

const toAppResetLink = (firebaseLink: string, origin: string): string => {
  const source = new URL(firebaseLink);
  const appLink = new URL("/reset-password", origin);
  appLink.search = source.search;
  return appLink.toString();
};

const generateFirebaseResetLink = async (email: string): Promise<string | null> => {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "timeline2-ebaf6";
  const accessToken = await getServiceAccountAccessToken();

  const response = await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "x-goog-user-project": projectId,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        requestType: "PASSWORD_RESET",
        email,
        returnOobLink: true,
      }),
    }
  );

  const payload = (await response.json()) as {
    oobLink?: string;
    error?: { message?: string };
  };

  const errorMessage = payload.error?.message || "";
  if (!response.ok) {
    if (errorMessage.includes("EMAIL_NOT_FOUND")) {
      return null;
    }
    throw new Error("Unable to create a password reset link.");
  }

  return payload.oobLink || null;
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const sendResetEmail = async (email: string, resetLink: string): Promise<void> => {
  const gmailUser = process.env.GMAIL_USER;
  const gmailPassword = process.env.GMAIL_APP_PASSWORD;

  if (!gmailUser || !gmailPassword) {
    throw new Error("Gmail credentials not configured.");
  }

  const safeLink = escapeHtml(resetLink);
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: gmailUser,
      pass: gmailPassword,
    },
  });

  await transporter.sendMail({
    from: `"Timeline App" <${gmailUser}>`,
    to: email,
    subject: "Reset your Timeline App password",
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111; max-width: 560px; margin: 0 auto; padding: 24px;">
        <h1 style="margin: 0 0 12px; font-size: 24px;">Timeline App</h1>
        <p>We received a request to reset the password for this account.</p>
        <p>
          <a href="${safeLink}" style="display: inline-block; background: #2563eb; color: #fff; text-decoration: none; padding: 12px 18px; border-radius: 6px;">
            Choose a new password
          </a>
        </p>
        <p>If the button does not work, copy and paste this link into your browser:</p>
        <p style="word-break: break-all;"><a href="${safeLink}">${safeLink}</a></p>
        <p>If you did not ask to reset your password, you can ignore this email.</p>
      </div>
    `,
  });
};

export async function POST(request: NextRequest) {
  try {
    if (!hasPasswordResetMailerCredentials()) {
      return NextResponse.json(
        { success: false, fallback: true, message: "Password reset mailer is not configured." },
        { status: 503 }
      );
    }

    const body = await request.json();
    const email = typeof body?.email === "string" ? body.email.trim() : "";

    if (!EMAIL_PATTERN.test(email)) {
      return NextResponse.json(
        { success: false, message: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const firebaseLink = await generateFirebaseResetLink(email);
    if (firebaseLink) {
      const resetLink = toAppResetLink(firebaseLink, getRequestOrigin(request));
      await sendResetEmail(email, resetLink);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const reason =
      error instanceof Error && error.message.includes("authorize")
        ? "authorize"
        : error instanceof Error && error.message.includes("reset link")
          ? "link"
          : error instanceof Error && error.message.toLowerCase().includes("gmail")
            ? "email"
            : "unknown";
    console.error("Error sending password reset email:", reason, error);
    return NextResponse.json(
      {
        success: false,
        message: "Unable to send reset email. Please try again.",
        reason,
      },
      { status: 500 }
    );
  }
}
