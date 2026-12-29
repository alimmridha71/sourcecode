"use client";

import { useActionState, useState } from "react";
import { Camera, GraduationCap, Heart, Sparkles } from "lucide-react";
import { saveCreatorOnboardingAction } from "@/actions/creator";
import { CREATOR_CATEGORIES } from "@/lib/data/creators-constants";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/utils";

type OnboardingProfile = {
  account_type: string;
  full_name: string | null;
  username: string | null;
  bio: string | null;
  creator_category: string | null;
  support_price: number;
  avatar_url: string | null;
  cover_url: string | null;
  social_links: Record<string, string | null>;
};

export function CreatorOnboardingForm({
  profile,
  appUrl,
}: {
  profile: OnboardingProfile;
  appUrl: string;
}) {
  const [state, action] = useActionState(saveCreatorOnboardingAction, null);
  const [accountType, setAccountType] = useState<"creator" | "member">(
    profile.account_type === "creator" ? "creator" : "member",
  );
  const [username, setUsername] = useState(profile.username ?? "");
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url ?? "");

  return (
    <form action={action} className="mx-auto max-w-2xl space-y-6 rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-card)] sm:p-8">
      <div className="text-center">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Complete your page</h1>
        <p className="mt-1.5 text-sm text-muted">
          Set up your profile to start receiving support and selling digital products.
        </p>
      </div>

      {state?.error ? <Alert tone="error">{state.error}</Alert> : null}
      {state?.ok ? <Alert tone="success">{state.message}</Alert> : null}

      {/* Profile Photo Preview */}
      <div className="flex flex-col items-center gap-2">
        <div className="relative">
          <div className="grid size-24 place-items-center overflow-hidden rounded-full border-4 border-amber-300 bg-amber-50 text-2xl font-extrabold text-amber-800 shadow-sm">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="Profile avatar" className="size-full object-cover" />
            ) : (
              (profile.full_name || "C").charAt(0).toUpperCase()
            )}
          </div>
          <span className="absolute bottom-0 right-0 grid size-8 place-items-center rounded-full border border-line bg-white text-ink shadow-sm">
            <Camera className="size-4" aria-hidden />
          </span>
        </div>
        <span className="text-xs font-medium text-muted">Profile Photo</span>
      </div>

      {/* Account Type Selector (matching SupportKori screenshot) */}
      <div>
        <span className="mb-2 block text-sm font-semibold text-ink">Account Type</span>
        <input type="hidden" name="account_type" value={accountType} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setAccountType("creator")}
            className={cn(
              "flex flex-col items-start gap-1 rounded-xl border-2 p-4 text-left transition",
              accountType === "creator"
                ? "border-ink bg-white shadow-sm"
                : "border-line bg-surface hover:border-ink/30",
            )}
          >
            <Heart className={cn("size-5", accountType === "creator" ? "text-ink" : "text-muted")} aria-hidden />
            <span className="mt-1 font-bold text-ink">Creator Account</span>
            <span className="text-xs text-muted">Receive support &amp; sell</span>
          </button>

          <button
            type="button"
            onClick={() => setAccountType("member")}
            className={cn(
              "flex flex-col items-start gap-1 rounded-xl border-2 p-4 text-left transition",
              accountType === "member"
                ? "border-ink bg-white shadow-sm"
                : "border-line bg-surface hover:border-ink/30",
            )}
          >
            <GraduationCap className={cn("size-5", accountType === "member" ? "text-ink" : "text-muted")} aria-hidden />
            <span className="mt-1 font-bold text-ink">Member Account</span>
            <span className="text-xs text-muted">Learn &amp; download</span>
          </button>
        </div>
      </div>

      <Field label="Display Name" name="full_name" error={state?.fieldErrors?.full_name}>
        <Input
          name="full_name"
          defaultValue={profile.full_name ?? ""}
          placeholder="e.g. Md. Sohel"
          required
          className="bg-surface"
        />
      </Field>

      {accountType === "creator" ? (
        <>
          <Field
            label="Creator Page Username"
            name="username"
            hint={
              <span>
                Your public page: <strong className="text-ink">{appUrl}/c/{username || "username"}</strong>
              </span>
            }
            error={state?.fieldErrors?.username}
          >
            <Input
              name="username"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))}
              placeholder="md-sohel"
              required
              className="bg-surface"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category / Niche" name="creator_category" error={state?.fieldErrors?.creator_category}>
              <Select name="creator_category" defaultValue={profile.creator_category ?? "Developers"} className="bg-surface">
                {CREATOR_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label="Price per Support (BDT ৳)"
              name="support_price"
              hint="Amount fans pay per 1x support"
              error={state?.fieldErrors?.support_price}
            >
              <Input
                name="support_price"
                type="number"
                min={10}
                step={10}
                defaultValue={profile.support_price ?? 50}
                required
                className="bg-surface"
              />
            </Field>
          </div>
        </>
      ) : null}

      <Field label="About" name="bio" error={state?.fieldErrors?.bio}>
        <Textarea
          name="bio"
          defaultValue={profile.bio ?? ""}
          placeholder="This creator hasn't written a bio yet, but they are awesome!"
          rows={3}
          className="bg-surface"
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Profile Photo URL" name="avatar_url" error={state?.fieldErrors?.avatar_url}>
          <Input
            name="avatar_url"
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="https://..."
            className="bg-surface"
          />
        </Field>
        <Field label="Cover Banner URL (optional)" name="cover_url" error={state?.fieldErrors?.cover_url}>
          <Input
            name="cover_url"
            defaultValue={profile.cover_url ?? ""}
            placeholder="https://..."
            className="bg-surface"
          />
        </Field>
      </div>

      {accountType === "creator" ? (
        <div className="grid gap-3 rounded-xl border border-line bg-surface/60 p-4 sm:grid-cols-2">
          <p className="sm:col-span-2 text-xs font-semibold uppercase tracking-wider text-muted">
            Social Links (optional)
          </p>
          <Field label="Website" name="website_url" error={state?.fieldErrors?.website_url}>
            <Input name="website_url" defaultValue={profile.social_links?.website ?? ""} placeholder="https://..." />
          </Field>
          <Field label="Facebook" name="facebook_url" error={state?.fieldErrors?.facebook_url}>
            <Input name="facebook_url" defaultValue={profile.social_links?.facebook ?? ""} placeholder="https://facebook.com/..." />
          </Field>
          <Field label="YouTube" name="youtube_url" error={state?.fieldErrors?.youtube_url}>
            <Input name="youtube_url" defaultValue={profile.social_links?.youtube ?? ""} placeholder="https://youtube.com/..." />
          </Field>
          <Field label="GitHub" name="github_url" error={state?.fieldErrors?.github_url}>
            <Input name="github_url" defaultValue={profile.social_links?.github ?? ""} placeholder="https://github.com/..." />
          </Field>
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-3 pt-2">
        <SubmitButton className="h-11 w-full bg-amber-400 text-ink hover:bg-amber-500 sm:w-auto">
          <Sparkles className="size-4" aria-hidden />
          {accountType === "creator" ? "Save & Launch Creator Page" : "Save Member Profile"}
        </SubmitButton>
      </div>
    </form>
  );
}
