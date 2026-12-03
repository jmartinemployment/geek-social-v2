/**
 * GET/PUT api/workspace/library: the workspace's Media Library, the folder the person chose in the app, as they chose it, and the
 * identity of the drive it is on. Every computer the person signs in on uses the same one. A type only, so browser code may name it.
 */
export interface MediaLibraryLocation {
  location: string;
  volumeId: string;
  setAt: string;
}
