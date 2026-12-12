import { createElement, type ReactNode } from "react";
import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import type { RouteTarget } from "flyck/kit";
import {
  LAYOUT_VERSION,
  layoutPalette,
  renderLayout,
  type DataInputOf,
  type DataOf,
  type DataValidator,
  type LayoutNode,
  type PaletteColor,
  type ThemeColors,
} from "@flyck/activity/widget";
import type { NotificationFields } from "../index";

/**
 * What a notification file's `content` returns: the standard notification, as `schedule` takes it
 * without `id` and `trigger`. `to` and `params` are typed against the route tree.
 */
export type NotificationContent<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = string,
> = RouteTarget<TRouter, TTo> & NotificationFields;

/** What `content`, `expanded` and `collapsed` receive. */
export interface NotificationProps<TData> {
  data: TData;
}

export interface NotificationOptions<TValidator extends DataValidator, TTo extends string | undefined> {
  /** Checks the data `notify` gets: a function returning it, or a Standard Schema. */
  validateData: TValidator;
  /** The standard notification built from the data: title, body, the route a tap opens, actions, channel. */
  content: (props: NotificationProps<DataOf<TValidator>>) => NotificationContent<RegisteredRouter, TTo>;
  /**
   * An optional custom view for the expanded notification, drawn natively with the layout
   * primitives: RemoteViews on Android, the Notification Content Extension on iOS (shown when the
   * notification is long-pressed). Without it the notification keeps the system's look.
   */
  expanded?: (props: NotificationProps<DataOf<TValidator>>) => ReactNode;
  /**
   * An optional custom view for the collapsed notification, Android only: it replaces the title and
   * body row (about 48 dp tall). iOS always draws its own banner.
   */
  collapsed?: (props: NotificationProps<DataOf<TValidator>>) => ReactNode;
}

/** What a notification with a custom view sends: the layouts and the theme colours they name. */
export interface NotificationViewPayload {
  v: typeof LAYOUT_VERSION;
  /** The notification file's id. */
  id: string;
  expanded?: LayoutNode;
  collapsed?: LayoutNode;
  palette?: Record<string, PaletteColor>;
}

/** The themes a view's `theme.*` colours come from, as `getTheme("light")` and `getTheme("dark")` return them. */
export interface ViewThemes {
  light?: ThemeColors;
  dark?: ThemeColors;
}

/** A notification declared with `createNotification`, exported as `Notification` from its `*.notification.tsx` file. */
export interface Notification<TId extends string = string, TInput = any, TData = any> {
  readonly id: TId;
  /** Validates `notify`'s data; throws with the schema's issues. */
  validate(input: TInput): TData;
  /** The standard notification for the data. */
  content(props: NotificationProps<TData>): NotificationContent<AnyRouter, string | undefined>;
  /** Whether it has a custom view. */
  readonly hasView: boolean;
  /** Renders the custom view for the data, or undefined without one. */
  render(data: TData, themes?: ViewThemes): NotificationViewPayload | undefined;
  /** Types only. */
  readonly "~types"?: { input: TInput; data: TData };
}

export type AnyNotification = Notification<string, any, any>;

function validator<TInput, TData>(id: string, validateData: DataValidator): (input: TInput) => TData {
  if (typeof validateData === "function") return validateData as (input: TInput) => TData;
  const standard = validateData["~standard"];
  return (input) => {
    const result = standard.validate(input);
    if (result instanceof Promise) {
      throw new Error(`flyck: notification "${id}" has an async schema; validateData must validate synchronously.`);
    }
    const checked = result as { value?: unknown; issues?: ReadonlyArray<{ message: string }> };
    if (checked.issues !== undefined) {
      throw new Error(
        `flyck: notification "${id}" got invalid data: ${checked.issues.map((issue) => issue.message).join("; ")}`,
      );
    }
    return checked.value as TData;
  };
}

const noLinks = () => {
  throw new Error(
    "flyck: a notification view can't hold a Link; tapping the notification opens the route its content names.",
  );
};

/**
 * Declares a notification, in the `createFileRoute` style. Export it as `Notification` from a
 * `*.notification.tsx` file under the routes folder; `id` is the file name without
 * `.notification.tsx`, and the plugin checks they match. Show it anywhere by id with `notify` or
 * `getNotification`; never import its file.
 *
 * ```tsx
 * export const Notification = createNotification("new-message")({
 *   validateData: (data: { chatId: string; from: string; text: string }) => data,
 *   content: ({ data }) => ({ title: data.from, body: data.text, to: "/chats/$chatId", params: { chatId: data.chatId } }),
 *   expanded: ({ data }) => <Text>{data.text}</Text>, // optional
 * });
 * ```
 */
export function createNotification<const TId extends string>(id: TId) {
  return <TValidator extends DataValidator, const TTo extends string | undefined = undefined>(
    options: NotificationOptions<TValidator, TTo>,
  ): Notification<TId, DataInputOf<TValidator>, DataOf<TValidator>> => {
    const { expanded, collapsed } = options;
    const draw = (view: ((props: NotificationProps<unknown>) => ReactNode) | undefined, data: unknown) =>
      view === undefined ? undefined : renderLayout(createElement(view, { data }), { url: noLinks });
    return {
      id,
      validate: validator(id, options.validateData),
      content: options.content as unknown as Notification["content"],
      hasView: expanded !== undefined || collapsed !== undefined,
      render(data, themes = {}) {
        if (expanded === undefined && collapsed === undefined) return undefined;
        const layouts = {
          expanded: draw(expanded as (props: NotificationProps<unknown>) => ReactNode, data),
          collapsed: draw(collapsed as (props: NotificationProps<unknown>) => ReactNode, data),
        };
        const palette = layoutPalette(JSON.stringify(layouts), themes.light, themes.dark);
        return {
          v: LAYOUT_VERSION,
          id,
          ...(layouts.expanded === undefined ? {} : { expanded: layouts.expanded }),
          ...(layouts.collapsed === undefined ? {} : { collapsed: layouts.collapsed }),
          ...(palette === undefined ? {} : { palette }),
        };
      },
    };
  };
}

/**
 * Renders a notification's custom view for `data` to the JSON its native renderers draw, or
 * undefined without a view. For servers sending pushes: put the JSON under `flyck.view` in the
 * payload (and, on iOS, `category: "flyck.view.<id>"` in `aps`), and the app draws it while closed.
 */
export function renderNotificationView<TInput, TData>(
  notification: Notification<string, TInput, TData>,
  data: TInput,
  themes?: ViewThemes,
): NotificationViewPayload | undefined {
  return notification.render(notification.validate(data), themes);
}
