import { Brand } from "./Brand";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  GestureRecognizerState as State,
  PanGestureRecognizer,
  TapGestureRecognizer,
  Text,
  View,
  useRootContext,
  useSafeAreaInsets,
} from "nitro-ui-renderer";
import { loadHybrid } from "flyck/kit";
import {
  center,
  decodePosition,
  diameter,
  initialPosition,
  place,
  type Position,
  type Point,
  type Bounds,
} from "./launcherPosition";
import { setOverlayVisible } from "./overlayState";

interface Storage {
  getItem(key: string): string | undefined;
  setItem(key: string, value: string): void;
}
const arrow = { left: "›", right: "‹", top: "⌄", bottom: "⌃" };

export function Launcher({ windowId, reduceMotion }: { windowId: string; reduceMotion: boolean }) {
  const root = useRootContext();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState(() => root.view.getFrame());
  useLayoutEffect(() => {
    const sub = root.addOnSizeChangedListener((next) => setSize({ ...next, x: 0, y: 0 }));
    setSize(root.view.getFrame());
    return () => sub.remove();
  }, [root]);
  const bounds = useMemo(
    () => ({
      left: insets.left,
      top: insets.top,
      right: size.width - insets.right,
      bottom: size.height - insets.bottom,
    }),
    [size.width, size.height, insets.left, insets.top, insets.right, insets.bottom],
  );
  const key = "flyck.devtools.launcher.v1." + windowId;
  const [store] = useState(() => loadHybrid<Storage>("DurableStore"));
  const [position, setPosition] = useState<Position>(() => {
    try {
      return decodePosition(store?.getItem(key) ?? "null");
    } catch {
      return initialPosition;
    }
  });
  const saved = useRef(position);
  const live = useRef(position);
  const drag = useRef<{ start: Point; bounds: Bounds } | undefined>(undefined);
  const current = useRef(bounds);
  const flight = useRef(0);
  useLayoutEffect(() => {
    current.current = bounds;
    drag.current = undefined;
    live.current = saved.current;
    setPosition(saved.current);
    return () => {
      flight.current++;
      drag.current = undefined;
    };
  }, [bounds, reduceMotion]);

  const gestures = useMemo(() => {
    function draw(next: Position) {
      live.current = next;
      setPosition(next);
    }
    function save(next: Position) {
      saved.current = next;
      draw(next);
      try {
        store?.setItem(key, JSON.stringify(next));
      } catch {
        /* Remain usable without native storage. */
      }
    }
    const tap = new TapGestureRecognizer();
    tap.onTap = () => {
      if (drag.current) return;
      flight.current++;
      if (live.current !== saved.current) save(live.current);
      setOverlayVisible(true);
    };
    const pan = new PanGestureRecognizer();
    pan.maximumNumberOfTouches = 1;
    pan.onPan = (gesture, view) => {
      const state = gesture.state;
      if (state === State.Began) {
        flight.current++;
        drag.current = { start: center(live.current, current.current), bounds: current.current };
      }
      const active = drag.current;
      if (!active) return;
      if (state === State.Cancelled || state === State.Failed) {
        drag.current = undefined;
        draw(saved.current);
        return;
      }
      const delta = gesture.translation(view.parent ?? view);
      const point = { x: active.start.x + delta.x, y: active.start.y + delta.y };
      const next = place(point, active.bounds);
      if (state !== State.Ended) {
        draw(next);
        return;
      }
      drag.current = undefined;
      const corner = (next.x === 0 || next.x === 1) && (next.y === 0 || next.y === 1);
      if (next.edge || corner || reduceMotion || typeof requestAnimationFrame !== "function") {
        save(next);
        return;
      }
      // Cap coasting distance. Only deliberate drags may hide the launcher.
      const velocity = gesture.velocity(view.parent ?? view);
      const speed = Math.hypot(velocity.x, velocity.y);
      if (!Number.isFinite(speed) || speed < 400) {
        save(next);
        return;
      }
      const id = ++flight.current;
      const start = Date.now();
      const travel = Math.min(0.09, 160 / speed);
      draw(next);
      const tick = () => {
        if (id !== flight.current) return;
        const t = Math.min(1, Math.max(0, (Date.now() - start) / 220));
        const factor = travel * (1 - (1 - t) ** 3);
        const p = place({ x: point.x + velocity.x * factor, y: point.y + velocity.y * factor }, active.bounds, false);
        if (t === 1) save(p);
        else {
          draw(p);
          requestAnimationFrame(tick);
        }
      };
      requestAnimationFrame(tick);
    };
    return [tap, pan];
  }, [key, store, reduceMotion]);

  if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) return null;
  const { x, y } = center(position, bounds);
  const edge = position.edge;
  const hidden = edge && position.hidden;
  const vertical = edge === "left" || edge === "right";
  const align = (start: boolean) => (start ? ("flex-start" as const) : ("flex-end" as const));
  return (
    <View
      gestureRecognizers={gestures}
      layout={{
        position: "absolute",
        left: x - diameter / 2,
        top: y - diameter / 2,
        width: diameter,
        height: diameter,
        alignItems: edge && vertical ? align(edge === "left") : "center",
        justifyContent: edge && !vertical ? align(edge === "top") : "center",
      }}
    >
      <View
        layout={{
          width: hidden && vertical ? 22 : diameter,
          height: hidden && !vertical ? 22 : diameter,
          justifyContent: "center",
          alignItems: "center",
        }}
        style={{ cornerRadius: edge ? 9 : diameter / 2, background: hidden ? 0xea580cff : 0x00000000 }}
      >
        {hidden ? (
          <Text color={0xffffffff} fontWeight="bold" fontSize={18} iosRenderer="core-text" numberOfLines={1}>
            {arrow[edge]}
          </Text>
        ) : (
          <Brand size={diameter} />
        )}
      </View>
    </View>
  );
}
