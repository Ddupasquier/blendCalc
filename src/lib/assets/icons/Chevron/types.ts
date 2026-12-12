import type { BasicIconProps } from "../types";

type ChevronDirection = "up" | "right" | "down" | "left";

export type ChevronProps = BasicIconProps & {
	direction?: ChevronDirection;
};
