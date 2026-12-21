"use client"

import { useState } from "react"
import { useSearchParams } from "next/navigation"
import { useUser, useUserProfileMutation } from "@/lib/api/users"
import { ProfileInfoUpdateForm } from "@/components/ui/members/profile-info-update-form"
import { PasswordUpdateForm } from "@/components/ui/members/password-update-form"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "@/lib/toast"
import { useAuthStore } from "@/lib/providers/auth-store-provider"
import { Id } from "@/types/general"
import { NewUserPassword, UserProfileSave } from "@/types/user"
import { useUserPasswordMutation } from "@/lib/api/users"
import { useLogoutUser } from "@/lib/hooks/use-logout-user"
import { EntityApiError, isForbiddenError, PERMISSION_DENIED_MESSAGE } from "@/types/general"
import { FOCUS_PARAM, PROFILE_ZONE_FIELD } from "@/lib/timezone-menu"
import { passwordPolicyMessage } from "@/lib/password-policy"
import { unwrapOr } from "@/types/option"

function failureMessage(error: unknown, fallback: string): string {
    if (isForbiddenError(error)) return PERMISSION_DENIED_MESSAGE
    return unwrapOr(passwordPolicyMessage(error), fallback)
}

/** The error holds the request body, passwords included, so log only its status. */
function logFailure(what: string, error: unknown) {
    console.error(`Error updating ${what}:`, error instanceof EntityApiError ? error.status : "unknown")
}

export function MemberProfileContainer({ userId }: { userId: Id }) {
    const { userId: currentUserId, setTimezone } = useAuthStore((state) => state)
    const { user, isLoading, refresh } = useUser(userId)
    const { update: updateProfile, isLoading: isUpdating } = useUserProfileMutation()
    const { update: updatePassword } = useUserPasswordMutation()
    const [activeTab, setActiveTab] = useState("profile")
    // A time zone link followed from the Password tab opens the profile form it points at.
    const asksForZone = useSearchParams().get(FOCUS_PARAM) === PROFILE_ZONE_FIELD
    if (asksForZone && activeTab !== "profile") setActiveTab("profile")
    const logoutUser = useLogoutUser()

    const handleProfileUpdate = async (
        profile: UserProfileSave
    ) => {
        try {
            await updateProfile(userId, profile)
            toast("Profile updated")
            
            // Update auth store timezone if it was changed
            if (profile.timezone) {
                setTimezone(profile.timezone)
            }
            
            refresh()
        } catch (error) {
            toast(failureMessage(error, "Couldn't update your profile"))
            logFailure("profile", error)
        }
    }

    const handlePasswordUpdate = async (updatedPassword: NewUserPassword) => {
        try {
            await updatePassword(userId, updatedPassword)
            toast("Password updated")
            // Logout the user when the password is updated
            logoutUser()
        } catch (error) {
            toast(failureMessage(error, "Couldn't update your password"))
            logFailure("password", error)
        }
    }

    if (isLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <div className="text-center">
                    <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto"></div>
                    <p className="mt-2">Loading member profile...</p>
                </div>
            </div>
        )
    }

    // Only allow users to update their own information
    if (userId !== currentUserId) {
        return (
            <Card>
                <CardHeader>
                    <div className="text-lg font-bold">
                        <CardTitle>You can only update your own profile.</CardTitle>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="text-lg font-bold">
                        <CardDescription>To update your profile, log in as the user you want to update.</CardDescription>
                    </div>
                </CardContent>
            </Card>
        )
    }

    return (
            <Card>
                <CardHeader>
                    <CardTitle>Member Profile</CardTitle>
                    <CardDescription>Update your account information and password</CardDescription>
                </CardHeader>
                <CardContent>
                    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                        <TabsList className="grid w-full grid-cols-2">
                            <TabsTrigger value="profile">Profile Information</TabsTrigger>
                            <TabsTrigger value="password">Password</TabsTrigger>
                        </TabsList>
                        <TabsContent value="profile" className="mt-6">
                            <ProfileInfoUpdateForm user={user} onSubmit={handleProfileUpdate} isSubmitting={isUpdating} />
                        </TabsContent>
                        <TabsContent value="password" className="mt-6">
                            <PasswordUpdateForm onSubmit={handlePasswordUpdate} isSubmitting={isUpdating} />
                        </TabsContent>
                    </Tabs>
                </CardContent>
            </Card>
    )
}
