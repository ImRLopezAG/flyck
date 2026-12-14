import defaultMdxComponents from "fumadocs-ui/mdx";
import { DocsBody } from "fumadocs-ui/layouts/spacious/page";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import { Step, Steps } from "fumadocs-ui/components/steps";
import { TypeTable } from "fumadocs-ui/components/type-table";
import * as Twoslash from "fumadocs-twoslash/ui";
import type { MDXComponents } from "mdx/types";
import { Status } from "./status";
import { File, Files, Folder } from "./files";
import { DeviceMedia, DevtoolsGallery, DeviceShot, Screenshot } from "./device-media";
import { ComponentPreview } from "./component-preview";
import { FlyckVersion, StarterDependencies } from "./versions";
import { ApiMeta, ApiTable } from "./api";

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    ...Twoslash,
    TypeTable,
    Tab,
    Tabs,
    Step,
    Steps,
    Status,
    Files,
    Folder,
    File,
    FlyckVersion,
    StarterDependencies,
    DeviceMedia,
    DevtoolsGallery,
    DeviceShot,
    Screenshot,
    ComponentPreview,
    ApiMeta,
    ApiTable,
    ...components,
  } satisfies MDXComponents;
}

export default getMDXComponents({ wrapper: DocsBody });
