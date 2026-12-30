import type MoqPublish from "@moq/publish/element";
import type MoqWatch from "@moq/watch/element";

// Keep the external demos/voice SolidJS source type-safe until its VoiceDemo mount is migrated.
declare module "solid-js" {
	namespace JSX {
		type ElementProps<T> = {
			[K in keyof T as `prop:${string & K}`]?: T[K];
		} & HTMLAttributes<T>;

		interface IntrinsicElements {
			"moq-publish": ElementProps<MoqPublish>;
			"moq-watch": ElementProps<MoqWatch>;
		}
	}
}
