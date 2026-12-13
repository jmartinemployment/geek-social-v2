import type { LibraryFile } from "@/lib/browser/app-bridge";

/**
 * A folder's files grouped by the folder they are in: the top folder's own files first, open, then each folder below it (such as
 * Images/Post graphics, where the graphics Geek-Social makes go) folded shut with its count, so the person's own files are not
 * buried under what the app made. Each group keeps the newest first.
 */
export function groupsOf(
  folder: string,
  files: readonly LibraryFile[],
): { path: string; files: LibraryFile[] }[] {
  const groups = new Map<string, LibraryFile[]>();
  for (const file of files) {
    const slash = file.libraryName.lastIndexOf("/");
    const path = slash > 0 ? file.libraryName.slice(0, slash) : folder;
    const key = path.toLowerCase() === folder.toLowerCase() ? folder : path;
    groups.set(key, [...(groups.get(key) ?? []), file]);
  }
  return [...groups.entries()]
    .map(([path, grouped]) => ({ path, files: grouped }))
    .sort((a, b) =>
      a.path === folder
        ? -1
        : b.path === folder
          ? 1
          : a.path.localeCompare(b.path),
    );
}
