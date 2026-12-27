import React, { useState, useEffect } from 'react';
import { socket } from "@/lib/app-socket"

const Online = ({ id, className }: { id: any, className?: string }) => {
  const [online, setOnline] = useState(false)

  useEffect(() => {
    socket.emit('get_online_status', id, response => {
      setOnline(response)
    });
  }, [id])

  return (
    <div className={className || 'my-auto h-3'}>
      <div className={`mr-1 w-3 h-3 rounded-full border-2 border-white ${online ? "bg-green-500" : "bg-gray-400"}`}></div>
    </div>
  );
};

export default Online;
