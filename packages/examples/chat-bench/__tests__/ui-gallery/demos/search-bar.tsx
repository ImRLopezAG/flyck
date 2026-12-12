import { SearchBar, VStack } from "@flyck/ui";
import { useState } from "react";

export function SearchBarDemo() {
  const [query, setQuery] = useState("");
  const [docked, setDocked] = useState("Maya");
  return (
    <VStack spacing={16}>
      <SearchBar value={query} onChangeText={setQuery} placeholder="Search chats" />
      <SearchBar value={docked} onChangeText={setDocked} placeholder="Search people" docked />
    </VStack>
  );
}
