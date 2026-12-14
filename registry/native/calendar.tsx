import { Motion, motionPresets } from "flyck/motion";
import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { useScaledFontSize } from "flyck/kit";
import { Button } from "./button";
import { Row, Stack } from "./layout";
import { useColors } from "./theme";
import { monthWeeks, sameDay, startOfMonth } from "./calendar-dates";

export interface CalendarProps {
  mode?: "single";
  selected?: Date;
  defaultSelected?: Date;
  onSelect?: (day: Date | undefined) => void;
  required?: boolean;
  disabled?: (day: Date) => boolean;
  month?: Date;
  defaultMonth?: Date;
  onMonthChange?: (month: Date) => void;
  today?: Date;
  showOutsideDays?: boolean;
  weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
}

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Two rounded strokes avoid a platform-specific drawable dependency.
function Chevron({ previous }: { previous: boolean }) {
  const colors = useColors();
  return (
    <View layout={{ width: 16, height: 16 }} style={{ rotate: previous ? 180 : 0 }}>
      {[-1, 1].map((sign) => (
        <View
          key={sign}
          layout={{ position: "absolute", width: 8, height: 1.6, left: 4, top: 7.2 + sign * 2.35 }}
          style={{ rotate: sign * -45, background: colors.foreground, cornerRadius: 1 }}
        />
      ))}
    </View>
  );
}

export function Calendar(props: CalendarProps) {
  const { today = new Date(), weekStartsOn = 0, showOutsideDays = true } = props;
  const colors = useColors();
  const scaled = useScaledFontSize();
  const [value, setValue] = useState(props.defaultSelected);
  const selected = "selected" in props ? props.selected : value;
  const [page, setPage] = useState(() => props.defaultMonth ?? selected ?? today);
  const month = props.month ?? page;
  const weeks = monthWeeks(month, weekStartsOn);
  const cell = Math.max(32, scaled(26));
  function navigate(date: Date) {
    if (!props.month) setPage(date);
    props.onMonthChange?.(date);
  }
  return (
    <Stack layout={{ padding: 12, width: cell * 7 + 24, maxWidth: "100%" }} style={{ background: colors.background }}>
      <Row layout={{ justifyContent: "space-between", marginBottom: 8 }}>
        <Button
          size="icon-sm"
          variant="ghost"
          accessibilityLabel="Previous month"
          onPress={() => navigate(startOfMonth(month, -1))}
        >
          <Chevron previous />
        </Button>
        <Motion.View
          key={month.getFullYear() * 12 + month.getMonth()}
          {...motionPresets.fade}
          layout={{ flexShrink: 1 }}
        >
          <Text
            iosRenderer="label"
            layout={{ flexShrink: 1 }}
            color={colors.foreground}
            fontWeight="medium"
            fontSize={scaled(14)}
          >
            {`${months[month.getMonth()]} ${month.getFullYear()}`}
          </Text>
        </Motion.View>
        <Button
          size="icon-sm"
          variant="ghost"
          accessibilityLabel="Next month"
          onPress={() => navigate(startOfMonth(month, 1))}
        >
          <Chevron previous={false} />
        </Button>
      </Row>
      <Row layout={{ gap: 0 }}>
        {weekdays.map((_, i) => (
          <Text
            numberOfLines={1}
            iosRenderer="core-text"
            key={i}
            layout={{ flex: 1 }}
            textAlign="center"
            color={colors.mutedForeground}
            fontSize={scaled(12.8)}
          >
            {weekdays[(i + weekStartsOn) % 7]!.slice(0, 2)}
          </Text>
        ))}
      </Row>
      {weeks.map((week) => (
        <Row key={week[0]!.getTime()} layout={{ gap: 0 }}>
          {week.map((day) => {
            const outside = day.getMonth() !== month.getMonth();
            const active = sameDay(day, selected);
            const current = sameDay(day, today);
            const key = day.getTime();
            if (outside && !showOutsideDays) return <View key={key} layout={{ flex: 1 }} />;
            return (
              <Button
                key={key}
                hitSize={0}
                layout={{ flex: 1, minWidth: 0, minHeight: cell, paddingHorizontal: 0 }}
                variant={active ? "default" : current ? "secondary" : "ghost"}
                size="icon-sm"
                selected={active}
                disabled={props.disabled?.(day) ?? false}
                color={active ? colors.primaryForeground : outside ? colors.mutedForeground : colors.foreground}
                accessibilityLabel={`${current ? "Today, " : ""}${weekdays[day.getDay()]}, ${months[day.getMonth()]} ${day.getDate()}, ${day.getFullYear()}`}
                onPress={() => {
                  const next = active && !props.required ? undefined : day;
                  if (!("selected" in props)) setValue(next);
                  props.onSelect?.(next);
                  if (outside) navigate(startOfMonth(day));
                }}
              >
                {String(day.getDate())}
              </Button>
            );
          })}
        </Row>
      ))}
    </Stack>
  );
}
