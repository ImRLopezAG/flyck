import { Slider, VStack } from "@flyck/ui";
import { Text } from "nitro-ui-renderer";
import { useState } from "react";

export function SliderDemo() {
  const [volume, setVolume] = useState(0.6);
  const [rating, setRating] = useState(3);
  return (
    <VStack spacing={20}>
      <Slider value={volume} onChange={setVolume} />
      <Slider value={rating} onChange={setRating} min={0} max={5} step={1} />
      <Text>{`Rating: ${rating} of 5`}</Text>
    </VStack>
  );
}
