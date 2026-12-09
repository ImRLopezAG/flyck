import { createFileRoute, notFound } from "flyck";
import { ImageDetailScreen, isBundledImageId } from "../../../../screens/ImagesScreen";

// The thumbnail and the detail image share an id, so the push zooms one into the other.
export const Route = createFileRoute("/_tabs/examples/images/$imageId")({
  params: {
    parse: ({ imageId }) => {
      if (!isBundledImageId(imageId)) throw notFound();
      return { imageId };
    },
    stringify: ({ imageId }) => ({ imageId }),
  },
  screen: ({ params }) => ({ title: "Image", sharedElementId: params.imageId }),
  component: function ImageDetail() {
    const { imageId } = Route.useParams();
    return <ImageDetailScreen imageId={imageId} />;
  },
});
