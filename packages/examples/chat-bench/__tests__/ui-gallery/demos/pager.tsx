import { Pager, VStack } from "@flyck/ui";
import { Text, View } from "nitro-ui-renderer";
import { useState } from "react";

const pages = [
  { title: "Welcome", color: "#4F46E5" },
  { title: "Chats", color: "#0EA5E9" },
  { title: "Calls", color: "#10B981" },
];

export function PagerDemo() {
  const [index, setIndex] = useState(0);
  return (
    <VStack spacing={12}>
      <Pager index={index} onIndexChange={setIndex} layout={{ height: 220 }}>
        {pages.map((page) => (
          <View
            key={page.title}
            layout={{ flex: 1, alignItems: "center", justifyContent: "center" }}
            style={{ background: page.color, cornerRadius: 20 }}
          >
            <Text fontSize={24} color="#FFFFFF">
              {page.title}
            </Text>
          </View>
        ))}
      </Pager>
      <Text>{`Page ${index + 1} of ${pages.length}`}</Text>
    </VStack>
  );
}
