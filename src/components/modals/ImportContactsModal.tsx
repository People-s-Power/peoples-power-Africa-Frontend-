import React, { useRef } from "react"
import { Modal } from "rsuite"

interface ImportContactsModalProps {
    open: boolean
    onClose: () => void
    onImport: (file: File) => void
}

const ImportContactsModal: React.FC<ImportContactsModalProps> = ({ open, onClose, onImport }) => {
    const fileInputRef = useRef<HTMLInputElement>(null)

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            onImport(e.target.files[0])
            onClose()
        }
    }

    return (
        <Modal open={open} onClose={onClose} size="xs">
            <Modal.Header>
                <Modal.Title>Import Contacts (CSV)</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                <div className="space-y-4">
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv"
                        onChange={handleFileChange}
                        className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-[#0B6E4F] file:text-white hover:file:bg-[#e59400]"
                    />
                    <p className="text-xs text-gray-500">Select a CSV file with your contacts. The first row should be headers.</p>
                </div>
            </Modal.Body>
        </Modal>
    )
}

export default ImportContactsModal
