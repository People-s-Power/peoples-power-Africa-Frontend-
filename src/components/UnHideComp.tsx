import React, { useState } from 'react';
import { toast } from "react-toastify"
import { UNHIDE } from "apollo/queries/generalQuery"
import { useActingProfile } from "hooks/use-acting-profile"
import { interactionMessage, runInteraction } from "utils/interactions"

const UnHideComp = ({ id, toggle }: { id: string, toggle: any }) => {
  const { actor } = useActingProfile()
  const [show, setShow] = useState(false)

  const setUndo = async () => {
    if (!actor) return
    const fallback = "We couldn't bring this back. Please try again."
    try {
      await runInteraction(UNHIDE, "unhide", { authorId: actor.id, itemId: id }, actor, fallback)
      setShow(true)
      toggle(false)
    } catch (e) {
      toast.error(interactionMessage(e, fallback), { toastId: "interaction-error" })
    }
  }

  return (
    show === false &&
    <div className='fixed z-30 left-0 right-0 w-full lg:bottom-10 sm:bottom-0'>
      <div className="flex px-6 lg:w-1/2 mx-auto justify-between bg-white shadow-lg border rounded-lg py-2">
        <div className='my-auto'>You have just removed an item from your timeline.</div>
        <button className='p-2 bg-warning text-white' onClick={() => setUndo()}>Undo</button>
        <img src="/images/close.png" onClick={() => setShow(true)} className="cursor-pointer w-3 h-3 ml-6 my-auto" alt="" />
      </div>
    </div>
  );
};

export default UnHideComp;