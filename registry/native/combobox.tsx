import { useState } from "react";
import { Button } from "./button";
import { Command, type CommandItem } from "./command";
import { BottomPanel, useDisclosure, type OverlayProps } from "./overlay";

export interface ComboboxProps extends Omit<OverlayProps, "children"> {
  items: readonly CommandItem[];
  label: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
}

export function Combobox({ items, label, value, defaultValue, onValueChange, disabled, ...props }: ComboboxProps) {
  const [local, setLocal] = useState(defaultValue);
  const selected = value ?? local;
  const title = items.find((item) => item.value === selected)?.label;
  const { open, setOpen } = useDisclosure({ ...props, children: null });
  return (
    <>
      <Button
        variant="outline"
        disabled={disabled}
        accessibilityLabel={[label, title, open && !disabled ? "Expanded" : "Collapsed"].filter(Boolean).join(", ")}
        onPress={() => setOpen(true)}
      >
        {title ?? label} ▾
      </Button>
      {open && !disabled && (
        <BottomPanel onDismiss={() => setOpen(false)}>
          <Command
            items={items}
            autoFocus
            placeholder={`Search ${label}`}
            selected={selected}
            onSelect={(next) => {
              if (value === undefined) setLocal(next);
              onValueChange?.(next);
              setOpen(false);
            }}
          />
          <Button variant="ghost" onPress={() => setOpen(false)}>
            Cancel
          </Button>
        </BottomPanel>
      )}
    </>
  );
}
