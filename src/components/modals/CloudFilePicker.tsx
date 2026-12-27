"use client"
import GoogleDrivePicker from "./GoogleDrivePicker"
import DropboxFilePicker from "./DropboxFilePicker"

/**
 * Entry point for cloud file picking. Kept as a thin dispatcher so callers
 * (MediaPicker) don't change: it renders the Google Picker for Drive (drive.file
 * per-file access via the Google-hosted overlay) and the custom browser for Dropbox.
 *
 * The Drive branch no longer lists files from our backend — the `drive.file` scope
 * cannot enumerate a user's Drive, so selection happens entirely through the
 * official Google Picker.
 */
interface CloudFilePickerProps {
	open: boolean
	onClose: () => void
	provider: "googleDrive" | "dropbox"
	connectionId: string
	userId: string
	orgId?: string
	mediaType?: "image" | "video" | "all"
	onSelect: (file: { url: string; type: "image" | "video"; name: string }) => void
}

const CloudFilePicker = ({ provider, ...props }: CloudFilePickerProps) => {
	if (provider === "googleDrive") {
		return <GoogleDrivePicker {...props} />
	}
	return <DropboxFilePicker {...props} />
}

export default CloudFilePicker
