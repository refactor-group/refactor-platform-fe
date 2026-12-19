import { ResultAsync } from "neverthrow";
import { EntityApi } from "@/lib/api/entity-api";
import { USERS_BASEURL } from "@/lib/api/users";
import { EntityApiError } from "@/types/entity-api-error";
import type { Id } from "@/types/general";
import type {
  NotificationSettings,
  NotificationSettingsUpdate,
} from "@/types/notification-settings";

const notificationSettingsUrl = (userId: Id): string =>
  `${USERS_BASEURL}/${userId}/notification_settings`;

export const NotificationSettingsApi = {
  get: (userId: Id): Promise<NotificationSettings> =>
    EntityApi.getFn<NotificationSettings>(notificationSettingsUrl(userId)),

  update: (
    userId: Id,
    changes: NotificationSettingsUpdate
  ): ResultAsync<NotificationSettings, EntityApiError> => {
    const url = notificationSettingsUrl(userId);
    return ResultAsync.fromPromise(
      EntityApi.updateFn<NotificationSettingsUpdate, NotificationSettings>(url, changes),
      (e) => EntityApiError.from("PUT", url, e)
    );
  },
};

const DEFAULT_SETTINGS: NotificationSettings = {
  suggested_actions_email_enabled: true,
  action_due_reminder_email_enabled: true,
};

/**
 * The signed-in user's notification settings. `update` shows the change at once
 * and puts the saved settings back if the PUT fails.
 */
export function useNotificationSettings(userId: Id) {
  const { loaded, isError, refresh } = EntityApi.useEntity<NotificationSettings>(
    userId ? notificationSettingsUrl(userId) : null,
    () => NotificationSettingsApi.get(userId),
    DEFAULT_SETTINGS
  );

  const update = (
    current: NotificationSettings,
    changes: NotificationSettingsUpdate
  ): ResultAsync<NotificationSettings, EntityApiError> => {
    void refresh({ ...current, ...changes }, { revalidate: false });
    return NotificationSettingsApi.update(userId, changes)
      .map((saved) => {
        void refresh(saved, { revalidate: false });
        return saved;
      })
      .mapErr((error) => {
        void refresh(current, { revalidate: false });
        return error;
      });
  };

  return { settings: loaded, isError: Boolean(isError), update };
}
