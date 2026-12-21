"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import { useSearchParams } from "next/navigation";
import type { User, UserProfileSave, UserProfileUpdate } from "@/types/user";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TimezoneSelector } from "@/components/ui/timezone-selector";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useReplaceSearchParams } from "@/lib/hooks/use-replace-search-params";
import { FILL_PARAM, FOCUS_PARAM, PROFILE_ZONE_FIELD as ZONE_FIELD, ProfileZoneFill } from "@/lib/timezone-menu";
import { usableBrowserZone } from "@/lib/timezone-display";
import { getBrowserTimezone } from "@/lib/timezone-utils";
import { None, unwrapOr } from "@/types/option";

interface ProfileInfoFormProps {
  user: User;
  onSubmit: (profile: UserProfileSave) => Promise<void>;
  isSubmitting: boolean;
}

export function ProfileInfoUpdateForm({
  user,
  onSubmit,
  isSubmitting,
}: ProfileInfoFormProps) {
  const { ref: zoneField, fill } = useZoneFieldAsk();
  const [formData, setFormData] = useState<UserProfileUpdate>(() => ({
    email: user.email,
    first_name: user.first_name,
    last_name: user.last_name,
    display_name: user.display_name,
    timezone: unwrapOr(fill, user.timezone || getBrowserTimezone()),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  // The link followed from this page, where the form is already up.
  const [askedFill, setAskedFill] = useState(fill);
  if (fill !== askedFill) {
    setAskedFill(fill);
    if (fill.some) setFormData((prev) => ({ ...prev, timezone: fill.val }));
  }
  const [currentPassword, setCurrentPassword] = useState("");
  const changesEmail = formData.email !== user.email;

  const clearError = (name: string) => {
    if (!errors[name]) return;
    setErrors((prev) => {
      const newErrors = { ...prev };
      delete newErrors[name];
      return newErrors;
    });
  };

  // Hiding the password field drops what was typed in it.
  const [asksPassword, setAsksPassword] = useState(changesEmail);
  if (changesEmail !== asksPassword) {
    setAsksPassword(changesEmail);
    if (!changesEmail) {
      setCurrentPassword("");
      clearError("current_password");
    }
  }

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    clearError(name);
  };

  const handleCurrentPasswordChange = (e: ChangeEvent<HTMLInputElement>) => {
    setCurrentPassword(e.target.value);
    clearError("current_password");
  };

  const handleTimezoneChange = (value: string) => {
    setFormData((prev) => ({ ...prev, timezone: value }));
    clearError("timezone");
  };

  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.first_name.trim()) {
      newErrors.first_name = "First name is required";
    }

    if (!formData.last_name.trim()) {
      newErrors.last_name = "Last name is required";
    }

    if (!formData.display_name.trim()) {
      newErrors.display_name = "Display name is required";
    }

    if (!formData.email.trim()) {
      newErrors.email = "Email is required";
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = "Please enter a valid email address";
    }

    if (changesEmail && !currentPassword) {
      newErrors.current_password = "Enter your current password to change your email";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    await onSubmit(changesEmail ? { ...formData, current_password: currentPassword } : formData);
    setFormData((prev) => ({ ...prev }));
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="first_name">First Name</Label>
          <Input
            id="first_name"
            name="first_name"
            value={formData.first_name}
            onChange={handleInputChange}
            placeholder="Enter your first name"
            className={errors.first_name ? "border-red-500" : ""}
          />
          {errors.first_name && (
            <p className="text-sm text-red-500">{errors.first_name}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="last_name">Last Name</Label>
          <Input
            id="last_name"
            name="last_name"
            value={formData.last_name}
            onChange={handleInputChange}
            placeholder="Enter your last name"
            className={errors.last_name ? "border-red-500" : ""}
          />
          {errors.last_name && (
            <p className="text-sm text-red-500">{errors.last_name}</p>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="display_name">Display Name</Label>
        <Input
          id="display_name"
          name="display_name"
          value={formData.display_name}
          onChange={handleInputChange}
          placeholder="Enter your display name"
          className={errors.display_name ? "border-red-500" : ""}
        />
        {errors.display_name && (
          <p className="text-sm text-red-500">{errors.display_name}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          value={formData.email}
          onChange={handleInputChange}
          placeholder="Enter your email"
          className={errors.email ? "border-red-500" : ""}
        />
        {errors.email && <p className="text-sm text-red-500">{errors.email}</p>}
      </div>

      {changesEmail && (
        <div className="space-y-2">
          <Label htmlFor="current_password">Current Password</Label>
          <Input
            id="current_password"
            name="current_password"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={handleCurrentPasswordChange}
            placeholder="Enter your current password"
            className={errors.current_password ? "border-red-500" : ""}
          />
          {errors.current_password ? (
            <p className="text-sm text-red-500">{errors.current_password}</p>
          ) : (
            <p className="text-sm text-muted-foreground">Needed to change your email.</p>
          )}
        </div>
      )}

      <div className="space-y-2">
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Label htmlFor={ZONE_FIELD} className="cursor-help">
                Time Zone
              </Label>
            </TooltipTrigger>
            <TooltipContent>
              <p>
                The current time zone to use for properly displaying all dates
                and times.
              </p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <TimezoneSelector
          id={ZONE_FIELD}
          ref={zoneField}
          value={formData.timezone}
          keepListed={user.timezone}
          onValueChange={handleTimezoneChange}
          placeholder="Select your timezone"
          className={errors.timezone ? "border-red-500" : ""}
        />
        {errors.timezone && (
          <p className="text-sm text-red-500">{errors.timezone}</p>
        )}
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <span className="mr-2">Saving...</span>
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            </>
          ) : (
            "Save Profile"
          )}
        </Button>
      </div>
    </form>
  );
}

/**
 * Answers a profile link that asks for the zone field: focuses it, and with `fill=browser`
 * returns the browser's zone to fill in, unsaved. Then drops the ask from the URL.
 */
function useZoneFieldAsk() {
  const params = useSearchParams();
  const focused = params.get(FOCUS_PARAM) === ZONE_FIELD;
  const fillBrowser = focused && params.get(FILL_PARAM) === ProfileZoneFill.Browser;
  const fill = useMemo(() => (fillBrowser ? usableBrowserZone(getBrowserTimezone()) : None), [fillBrowser]);
  const replaceSearchParams = useReplaceSearchParams();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focused) return;
    ref.current?.focus();
    ref.current?.scrollIntoView({ block: "center" });
    replaceSearchParams((params) => {
      params.delete(FOCUS_PARAM);
      params.delete(FILL_PARAM);
    });
  }, [focused, replaceSearchParams]);
  return { ref, fill };
}
