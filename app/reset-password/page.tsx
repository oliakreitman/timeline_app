"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { confirmReset, verifyResetCode } from "@/lib/auth";

const getFriendlyResetError = (error: any): string => {
  const errorCode = error?.code || error?.message || "";

  if (errorCode.includes("expired-action-code")) {
    return "This reset link has expired. Please request a new one from the sign-in page.";
  }
  if (errorCode.includes("invalid-action-code")) {
    return "This reset link is invalid or has already been used. Please request a new one from the sign-in page.";
  }
  if (errorCode.includes("weak-password")) {
    return "Password is too weak. Please use at least 6 characters.";
  }
  if (errorCode.includes("network-request-failed")) {
    return "Network error. Please check your internet connection and try again.";
  }

  return "Unable to reset your password. Please request a new link from the sign-in page.";
};

const BackToSignInButton: React.FC = () => {
  const router = useRouter();
  return (
    <Button className="w-full" onClick={() => router.push("/")}>
      Back to Sign In
    </Button>
  );
};

const ResetPasswordForm: React.FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const oobCode = searchParams.get("oobCode") || "";
  const mode = searchParams.get("mode");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [checkingCode, setCheckingCode] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    const checkCode = async () => {
      if (!oobCode || (mode && mode !== "resetPassword")) {
        setError("This reset link is missing or invalid. Please request a new one from the sign-in page.");
        setCheckingCode(false);
        return;
      }

      try {
        const accountEmail = await verifyResetCode(oobCode);
        setEmail(accountEmail);
      } catch (verifyError: any) {
        setError(getFriendlyResetError(verifyError));
      } finally {
        setCheckingCode(false);
      }
    };

    void checkCode();
  }, [oobCode, mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPasswordError(null);

    if (password.length < 6) {
      setPasswordError("Password must be at least 6 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setPasswordError("Passwords do not match. Please make sure both passwords are identical.");
      return;
    }

    setSaving(true);
    try {
      await confirmReset(oobCode, password);
      setSaved(true);
    } catch (saveError: any) {
      setError(getFriendlyResetError(saveError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-background py-12">
      <div className="container mx-auto px-4">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold mb-4 text-foreground">Timeline App</h1>
          <p className="text-muted-foreground">Choose a new password for your account</p>
        </div>

        <Card className="p-6 max-w-md mx-auto">
          <h2 className="text-2xl font-bold mb-2 text-center text-foreground">Reset Password</h2>

          {checkingCode ? (
            <p className="text-sm text-muted-foreground text-center mt-6">Checking your reset link...</p>
          ) : saved ? (
            <div className="mt-4 space-y-4">
              <div className="bg-green-100 dark:bg-green-900/20 border border-green-400 dark:border-green-800 text-green-700 dark:text-green-400 px-4 py-3 rounded">
                <p className="font-medium mb-2">Password saved</p>
                <p className="text-sm">
                  Your password has been updated. You can now sign in with your new password.
                </p>
              </div>
              <BackToSignInButton />
            </div>
          ) : error && !email ? (
            <div className="mt-4 space-y-4">
              <div className="bg-red-100 dark:bg-red-900/20 border border-red-400 dark:border-red-800 text-red-700 dark:text-red-400 px-4 py-3 rounded">
                {error}
              </div>
              <BackToSignInButton />
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground text-center mb-6">
                {email ? `Enter a new password for ${email}.` : "Enter a new password for your account."}
              </p>

              {error && (
                <div className="bg-red-100 dark:bg-red-900/20 border border-red-400 dark:border-red-800 text-red-700 dark:text-red-400 px-4 py-3 rounded mb-4">
                  {error}
                </div>
              )}

              {passwordError && (
                <div className="bg-red-100 dark:bg-red-900/20 border border-red-400 dark:border-red-800 text-red-700 dark:text-red-400 px-4 py-3 rounded mb-4">
                  {passwordError}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="password">New Password</Label>
                  <Input
                    id="password"
                    name="password"
                    type="password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (passwordError) setPasswordError(null);
                    }}
                    placeholder="Enter your new password (min 6 characters)"
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="confirmPassword">Repeat Password</Label>
                  <Input
                    id="confirmPassword"
                    name="confirmPassword"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (passwordError) setPasswordError(null);
                    }}
                    placeholder="Re-enter your new password"
                    required
                    className={confirmPassword && password && confirmPassword !== password ? "border-red-500 dark:border-red-400" : ""}
                  />
                </div>

                <Button type="submit" className="w-full" disabled={saving}>
                  {saving ? "Saving..." : "Save Password"}
                </Button>
              </form>

              <div className="mt-4 text-center">
                <Button
                  type="button"
                  variant="ghost"
                  className="text-primary hover:underline"
                  onClick={() => router.push("/")}
                >
                  ← Back to Sign In
                </Button>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
};

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <p className="text-muted-foreground">Loading...</p>
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
