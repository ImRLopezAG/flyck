import { Platform } from "nitro-ui-core";
import { Text, View, type ViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { useOptionalTheme, useScaledFontSize } from "flyck/kit";
import { rgba, useMaterialTheme } from "./base/materialTheme";
import { NativeRadioButton } from "./android/native";
import { CheckmarkRow } from "./Checkbox";
import { Section } from "./Form";

/** Props for a {@link RadioGroup}. */
export interface RadioGroupProps extends Omit<ViewProps, "children"> {
  /** The choices, in order. */
  options: readonly string[];
  /** The chosen option's index; -1 for none. The group shows what this says. */
  selectedIndex: number;
  /** Called with the index of the option tapped. */
  onChange?: (index: number) => void;
  /** Shown above the choices: the section header on iOS, a label on Android. */
  title?: string;
  disabled?: boolean;
}

/**
 * One choice of a few, all in view: an inline picker on iOS (a section of rows with a checkmark on
 * the chosen one, as in Settings) and a column of MaterialRadioButtons on Android.
 */
export function RadioGroup(props: RadioGroupProps): ReactNode {
  const { options, selectedIndex, onChange, title, disabled, ...view } = props;
  const off = disabled === true;
  if (Platform.OS === "android") return <MaterialRadioGroup {...props} />;
  return (
    <Section {...view} {...(title === undefined ? {} : { header: title })}>
      {options.map((option, index) => (
        <CheckmarkRow
          key={option}
          title={option}
          checked={index === selectedIndex}
          disabled={off}
          choice="single"
          onPress={() => onChange?.(index)}
        />
      ))}
    </Section>
  );
}

function MaterialRadioGroup(props: RadioGroupProps): ReactNode {
  const { options, selectedIndex, onChange, title, disabled, layout, ...view } = props;
  const theme = useMaterialTheme();
  const scaled = useScaledFontSize();
  const text = useOptionalTheme()?.colors.text;
  return (
    <View {...view} layout={{ flexDirection: "column", ...layout }}>
      {title === undefined ? null : (
        <Text
          layout={{ paddingVertical: 8 }}
          fontSize={scaled(14)}
          fontWeight="medium"
          {...(text === undefined ? {} : { color: text })}
        >
          {title}
        </Text>
      )}
      {options.map((option, index) => (
        <NativeRadioButton
          key={option}
          tintColor={rgba(theme.colors.primary)}
          selected={index === selectedIndex}
          label={option}
          disabled={disabled === true}
          onPress={() => onChange?.(index)}
        />
      ))}
    </View>
  );
}
