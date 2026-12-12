import { createNotification, HStack, Image, Text, VStack } from "@flyck/notifications/notification";

// A photo arriving in a chat: the system's standard notification (title, body, a Reply action, a
// tap that opens the chat), plus a custom expanded view with the sender's avatar and the photo.
// Android draws the view when the notification is expanded; iOS when it is long-pressed. The other
// message notifications keep the system's look. The app has no server: the photo and avatar are
// web URLs, as a server's would be (see helpers/incoming-messages.ts).
export const Notification = createNotification("photo-message")({
  validateData: (data: {
    chatId: string;
    /** The chat's title: the person, or the group. */
    chat: string;
    /** In a group, who sent it. */
    from?: string;
    photo: string;
    avatar?: string;
    caption?: string;
    /** The words the notification shows, in the app's language. */
    words: { photo: string; reply: string; placeholder: string; send: string };
  }) => data,
  content: ({ data }) => {
    const text = data.caption ?? `📷 ${data.words.photo}`;
    return {
      title: data.chat,
      body: data.from === undefined ? text : `${data.from}: ${text}`,
      to: "/chats/$chatId",
      params: { chatId: data.chatId },
      channel: "messages",
      actions: [
        {
          id: "reply",
          title: data.words.reply,
          textInput: { placeholder: data.words.placeholder, buttonTitle: data.words.send },
        },
      ],
    };
  },
  expanded: ({ data }) => (
    <VStack spacing={8}>
      <HStack spacing={10}>
        <Image src={data.avatar} size={32} round />
        <VStack spacing={1}>
          <Text font="headline" lineLimit={1}>
            {data.from ?? data.chat}
          </Text>
          <Text font="caption" color="secondary" lineLimit={1}>
            {data.from === undefined ? `📷 ${data.words.photo}` : data.chat}
          </Text>
        </VStack>
      </HStack>
      <Image src={data.photo} height={150} />
      {data.caption === undefined ? null : <Text lineLimit={2}>{data.caption}</Text>}
    </VStack>
  ),
});
