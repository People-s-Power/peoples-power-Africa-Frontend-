import React from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { cn } from "@/lib/utils"
import { SmartButton, type SmartButtonStatus } from "@/components/ui/smart-button"

interface ConfirmDialogProps {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
  title?: string
  description?: string
  cancelText?: string
  confirmText?: string
  variant?: "default" | "destructive"
  status?: SmartButtonStatus
}

export function ConfirmDialog({
  isOpen,
  onOpenChange,
  onConfirm,
  title = "Are you absolutely sure?",
  description = "This action cannot be undone.",
  cancelText = "Cancel",
  confirmText = "Confirm",
  variant = "default",
  status = "idle",
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={isOpen} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onOpenChange(false)}>
            {cancelText}
          </AlertDialogCancel>
          <SmartButton
            onClick={(e) => {
              e.preventDefault() // Prevent closing if we are in loading/success state? 
              // Actually let the caller handle closing via onOpenChange if they want, 
              // or let it close naturally if status is idle.
              onConfirm()
            }}
            status={status}
            variant={variant === "destructive" ? "destructive" : "default"}
          >
            {confirmText}
          </SmartButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
