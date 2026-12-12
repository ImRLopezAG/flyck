import { CameraView, isCameraAvailable, type CameraFacing, type CameraRef } from "@flyck/camera";
import { useT } from "@flyck/i18n";
import { permissions, usePermission } from "@flyck/permissions";
import { Button, Icon, toast } from "@flyck/ui";
import { AccessibleView, createFileRoute, notFound, useRouter } from "flyck";
import { TapGestureRecognizer, Text, View, useSafeAreaInsets, type SharedViewProps } from "nitro-ui-renderer";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { findChat } from "../lib/store";
import { chatFor, sendPicked } from "./modules/helpers/conversation";
import { signedIn } from "./modules/helpers/guard";

const WHITE = 0xffffffff;
const SHUTTER = 72;

// The camera, full screen, opened by the composer's camera button and the attach sheet's Camera.
// It asks for camera access through @flyck/permissions (the view never prompts), and a photo it
// takes goes to the chat as a picked photo does: shown at once, uploaded, then sent.
export const Route = createFileRoute("/camera/$chatId")({
  middleware: [signedIn],
  beforeLoad: ({ params }) => {
    if (findChat(params.chatId) === undefined) throw notFound();
  },
  presentation: "fullScreen",
  screen: ({ t }) => ({ title: t("Camera"), headerShown: false }),
  component: function Camera() {
    const { chatId } = Route.useParams();
    const router = useRouter();
    const t = useT();
    const insets = useSafeAreaInsets();
    const access = usePermission("camera");
    const camera = useRef<CameraRef>(null);
    const [facing, setFacing] = useState<CameraFacing>("back");
    const [ready, setReady] = useState(false);
    const [taking, setTaking] = useState(false);
    const words = {
      title: t("Sending to Flyck Chat"),
      photo: t("Uploading a photo"),
      video: t("Uploading a video"),
    };
    const failed = t("Could not take a photo");

    const close = () => {
      if (router.history.canGoBack()) router.history.back();
      else void router.navigate({ to: "/chats/$chatId", params: { chatId } });
    };

    // Opening the camera is the user's ask for it: prompt at once, the first time.
    const asked = useRef(false);
    useEffect(() => {
      if (access.status !== "undetermined" || asked.current) return;
      asked.current = true;
      void permissions
        .check("camera")
        .then((status) => (status === "undetermined" ? access.request() : status))
        .catch(() => {});
    }, [access]);

    const shoot = async () => {
      if (taking || !ready) return;
      setTaking(true);
      try {
        const photo = await camera.current!.takePhoto({ quality: 0.8 });
        const fileName = photo.path.split("/").pop() ?? "photo.jpg";
        sendPicked(
          chatFor(chatId),
          chatId,
          [
            {
              uri: photo.uri,
              type: "image",
              width: photo.width,
              height: photo.height,
              mimeType: "image/jpeg",
              fileName,
            },
          ],
          words,
        );
        close();
      } catch (error) {
        setTaking(false);
        toast.error({ title: failed, ...(error instanceof Error ? { description: error.message } : {}) });
      }
    };

    const closeButton = (
      <Round
        label={t("Close")}
        onPress={close}
        layout={{
          position: "absolute",
          top: insets.top + 8,
          left: 12,
          width: 44,
          height: 44,
          alignItems: "center",
          justifyContent: "center",
        }}
        style={{ background: 0x00000066, cornerRadius: 22 }}
      >
        <Icon icon={{ ios: "xmark", android: "close" }} size={22} color={WHITE} />
      </Round>
    );

    if (!isCameraAvailable(facing)) {
      return (
        <Message
          text={t("This device has no camera")}
          action={<Button title={t("Close")} onPress={close} />}
          close={closeButton}
        />
      );
    }
    if (access.status !== "granted") {
      // Android can ask again after one refusal (`denied`); otherwise only Settings can change it.
      const blocked = access.status === "blocked";
      return (
        <Message
          text={access.status === "undetermined" ? "" : t("Flyck Chat needs access to the camera to take photos.")}
          action={
            access.status === "undetermined" ? null : (
              <Button
                title={blocked ? t("Open Settings") : t("Allow the camera")}
                onPress={() => void (blocked ? permissions.openSettings() : access.request())}
              />
            )
          }
          close={closeButton}
        />
      );
    }
    return (
      <View layout={{ flex: 1 }} style={{ background: 0x000000ff }}>
        <CameraView
          ref={camera}
          facing={facing}
          layout={{ flex: 1 }}
          onReady={() => setReady(true)}
          onError={(error) => {
            setReady(false);
            // Missing access shows the screen above once the status is checked again.
            if (error.code !== "permission") toast.error({ title: failed, description: error.message });
          }}
        />
        {closeButton}
        <View
          layout={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: insets.bottom + 24,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Round
            label={t("Take photo")}
            onPress={() => void shoot()}
            layout={{ width: SHUTTER, height: SHUTTER, borderWidth: 5 }}
            style={{ borderColor: WHITE, cornerRadius: SHUTTER / 2, background: taking ? 0xffffff99 : 0xffffff33 }}
          />
          {isCameraAvailable(facing === "back" ? "front" : "back") ? (
            <Round
              label={t("Switch camera")}
              onPress={() => {
                setReady(false);
                setFacing(facing === "back" ? "front" : "back");
              }}
              layout={{
                position: "absolute",
                right: 32,
                width: 48,
                height: 48,
                alignItems: "center",
                justifyContent: "center",
              }}
              style={{ background: 0x00000066, cornerRadius: 24 }}
            >
              <Icon icon={{ ios: "arrow.triangle.2.circlepath.camera", android: "refresh" }} size={24} color={WHITE} />
            </Round>
          ) : null}
        </View>
      </View>
    );
  },
});

/** A round control the screen reader reads as a button with `label`. */
function Round({
  label,
  onPress,
  layout,
  style,
  children,
}: {
  label: string;
  onPress: () => void;
  layout: SharedViewProps["layout"];
  style: SharedViewProps["style"];
  children?: ReactNode;
}) {
  const latest = useRef(onPress);
  latest.current = onPress;
  const tap = useMemo(() => {
    const recognizer = new TapGestureRecognizer();
    recognizer.onTap = () => latest.current();
    return [recognizer];
  }, []);
  return (
    <AccessibleView
      accessibilityLabel={label}
      accessibilityRole="button"
      gestureRecognizers={tap}
      layout={{ alignItems: "center", justifyContent: "center", ...layout }}
      style={style}
    >
      {children}
    </AccessibleView>
  );
}

function Message({ text, action, close }: { text: string; action: ReactNode; close: ReactNode }) {
  return (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 16 }}>
      {text === "" ? null : (
        <Text fontSize={17} textAlign="center" numberOfLines={0} iosRenderer="label">
          {text}
        </Text>
      )}
      {action}
      {close}
    </View>
  );
}
