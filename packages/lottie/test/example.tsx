import { useRef } from "react";
import { Motion } from "flyck/motion";
import { Lottie, type LottieRef } from "@flyck/lottie";
import pulse from "@flyck/lottie/pulse.json";

export function Pulse() {
  const player = useRef<LottieRef>(null);
  return (
    <Motion.View initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <Lottie ref={player} source={pulse} autoplay loop layout={{ width: 96, height: 96 }} />
    </Motion.View>
  );
}
