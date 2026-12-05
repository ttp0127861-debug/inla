/** `data-testid` của ô nhập trong bảng BM02, duy nhất theo số dòng và tên trường (SIT chọn ô bằng id này). */
export function bm02TestId(lineNumber: number, name: string): string {
  return `bm02-${lineNumber}-${name}`;
}
