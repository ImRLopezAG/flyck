import { TextField, VStack } from "@flyck/ui";
import { useState } from "react";

export function TextFieldDemo() {
  const [email, setEmail] = useState("maya@example");
  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");
  return (
    <VStack spacing={16}>
      <TextField
        value={email}
        onChangeText={setEmail}
        label="Email"
        keyboardType="email"
        autoComplete="email"
        error={email.includes(".") ? undefined : "Enter a valid email"}
      />
      <TextField value={password} onChangeText={setPassword} label="Password" placeholder="Password" secure />
      <TextField value={note} onChangeText={setNote} placeholder="Add a note" multiline={{ maxLines: 4 }} />
    </VStack>
  );
}
