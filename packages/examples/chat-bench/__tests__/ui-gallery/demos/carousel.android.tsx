import { Carousel } from "@flyck/ui/android";

export function CarouselDemo() {
  return (
    <Carousel
      items={[
        { title: "Lisbon", color: "#F59E0B" },
        { title: "Kyoto", color: "#EF4444" },
        { title: "Oslo", color: "#0EA5E9" },
        { title: "Lima", color: "#10B981" },
      ]}
      onItemPress={(index) => console.log(index)}
    />
  );
}
