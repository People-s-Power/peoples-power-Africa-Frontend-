import * as React from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Loader2, Check, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button, type ButtonProps } from "./button"

export type SmartButtonStatus = "idle" | "loading" | "success" | "error"

interface SmartButtonProps extends ButtonProps {
  status: SmartButtonStatus
  successText?: string
  errorText?: string
}

const SmartButton = React.forwardRef<HTMLButtonElement, SmartButtonProps>(
  ({ className, status, children, successText, errorText, disabled, ...props }, ref) => {
    const isPending = status === "loading"
    const isSuccess = status === "success"
    const isError = status === "error"

    return (
      <Button
        ref={ref}
        className={cn(
          "relative min-w-[100px] transition-all duration-300 overflow-hidden",
          isSuccess && "bg-green-600 hover:bg-green-600 text-white border-green-600",
          isError && "bg-destructive hover:bg-destructive text-destructive-foreground",
          className
        )}
        disabled={isPending || isSuccess || disabled}
        {...props}
      >
        <AnimatePresence mode="wait" initial={false}>
          {isPending ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex items-center justify-center gap-2"
            >
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Please wait...</span>
            </motion.div>
          ) : isSuccess ? (
            <motion.div
              key="success"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              className="flex items-center justify-center gap-2"
            >
              <motion.div
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.4, delay: 0.1 }}
              >
                <Check className="h-4 w-4" />
              </motion.div>
              <span>{successText || "Success!"}</span>
            </motion.div>
          ) : isError ? (
            <motion.div
              key="error"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              className="flex items-center justify-center gap-2"
            >
              <X className="h-4 w-4" />
              <span>{errorText || "Error!"}</span>
            </motion.div>
          ) : (
            <motion.div
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex items-center justify-center gap-2"
            >
              {children}
            </motion.div>
          )}
        </AnimatePresence>
      </Button>
    )
  }
)
SmartButton.displayName = "SmartButton"

export { SmartButton }
