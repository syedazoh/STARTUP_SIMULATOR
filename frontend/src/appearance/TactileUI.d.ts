export interface MagneticButtonProps {
  as?: "button" | "a";
  href?: string;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  className?: string;
  maxOffset?: number;
  children?: unknown;
  [key: string]: unknown;
}
export function MagneticButton(props: MagneticButtonProps): any;

export interface HoldToConfirmButtonProps {
  onConfirm?: () => void;
  duration?: number;
  label?: string;
  holdingLabel?: string;
  confirmedLabel?: string;
  className?: string;
  disabled?: boolean;
  [key: string]: unknown;
}
export function HoldToConfirmButton(props: HoldToConfirmButtonProps): any;

export interface PillRect {
  left: number;
  top: number;
  width: number;
  height: number;
  visible: boolean;
}
export function usePillGlide(activeKey: unknown): {
  containerRef: { current: HTMLDivElement | null };
  pill: PillRect;
};

export interface SearchExpandProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}
export function SearchExpand(props: SearchExpandProps): any;

export interface SkeletonHandoffProps {
  loading: boolean;
  rows?: number;
  className?: string;
  children?: unknown;
}
export function SkeletonHandoff(props: SkeletonHandoffProps): any;

export interface OriginMenuProps {
  label: unknown;
  triggerClassName?: string;
  menuClassName?: string;
  children?: unknown;
}
export function OriginMenu(props: OriginMenuProps): any;

export function useVelocityTilt(maxDeg?: number): {
  ref: { current: HTMLElement | null };
  onPointerMove: (e: any) => void;
  onPointerLeave: () => void;
};
