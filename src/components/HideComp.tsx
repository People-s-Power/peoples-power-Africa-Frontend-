import React from "react"
import { toast } from "react-toastify"
import { HIDE } from "apollo/queries/generalQuery"
import { useActingProfile } from "hooks/use-acting-profile"
import { interactionMessage, LOGIN_MESSAGE, runInteraction } from "utils/interactions"

interface IProps {
  id: string;
  toggle?: (hidden: boolean) => void
}

const HideComp = ({ id, toggle }: IProps) => {
  const { actor } = useActingProfile()

  const hide = async () => {
    if (!actor) return toast.warn(LOGIN_MESSAGE, { toastId: "interaction-login" })
    const fallback = "We couldn't hide this. Please try again."
    try {
      await runInteraction(HIDE, "hideFor", { authorId: actor.id, itemId: id }, actor, fallback)
      toggle?.(true)
    } catch (e) {
      toast.error(interactionMessage(e, fallback), { toastId: "interaction-error" })
    }
  }

  return (
    <div className='w-[10%] my-auto ml-auto'>
      <img src="/images/close.png" onClick={() => hide()} className="cursor-pointer w-3 h-3 ml-auto my-auto" alt="Hide" />
    </div>
  );
};

export default HideComp;
