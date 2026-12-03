import { type SkeletonPreset, SkeletonBar, AvatarRowSkeleton, ActionsSkeleton } from "./Skeleton";

export function skeletonCell(preset: SkeletonPreset) {
  if (preset === "avatarRow") return <AvatarRowSkeleton />;
  if (preset === "actions") return <ActionsSkeleton />;
  return <SkeletonBar preset={preset} />;
}
