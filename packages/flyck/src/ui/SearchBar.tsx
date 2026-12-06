import type { SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { NativeSearchBar, useControlTint } from "./base/controls";
import { platformProps } from "./Button";

/** Props a search bar has on both platforms. */
export interface SearchBarOptions {
  /** The query; the bar shows what this says. */
  value: string;
  onChangeText?: (text: string) => void;
  /** Called with the query when the keyboard's search key is pressed. */
  onSubmit?: (text: string) => void;
  placeholder?: string;
}

/** Android options; they win over the shared props. */
export interface AndroidSearchBarOptions extends Partial<SearchBarOptions> {
  /** Material 3's docked search bar, which keeps its place and is at most 360dp wide. */
  docked?: boolean;
}

/** Props for a {@link SearchBar}. `docked` applies on Android only. */
export type SearchBarProps = Omit<SharedViewProps, "children"> &
  SearchBarOptions & { docked?: boolean; ios?: Partial<SearchBarOptions>; android?: AndroidSearchBarOptions };

/** A search field: a UISearchBar on iOS, Material's search bar or with `docked` its docked search bar on Android. */
export function SearchBar(props: SearchBarProps): ReactNode {
  const { value, onChangeText, onSubmit, placeholder, docked, ...view } = platformProps(props);
  const tintColor = useControlTint();
  return (
    <NativeSearchBar
      tintColor={tintColor}
      {...view}
      value={value}
      placeholder={placeholder ?? ""}
      docked={docked === true}
      onChangeText={(text) => onChangeText?.(text)}
      onSubmit={(text) => onSubmit?.(text)}
    />
  );
}

/** {@link SearchBar} under Compose's name for the docked variant; pass `docked` for its look. */
export const DockedSearchBar = SearchBar;
