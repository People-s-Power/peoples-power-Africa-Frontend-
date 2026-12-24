import React, { useState, useCallback } from 'react';
import ImageViewer from './ImageViewer';
import MotionImage from './motion/MotionImage';

const ImageCarousel = ({ image }: { image: any }) => {
  const [currentImage, setCurrentImage] = useState(0);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  // const [images, setImages] = useState(image);
  const multi = Array.isArray(image) && image.filter(Boolean).length > 1;


  const openImageViewer = useCallback((index) => {
    setCurrentImage(index);
    setIsViewerOpen(true);
  }, []);

  const closeImageViewer = () => {
    setCurrentImage(0);
    setIsViewerOpen(false);
  };

  return (
    <div>
      <div className="relative">
        <div className="grid grid-flow-col auto-cols-auto grid-flow-row auto-rows-auto gap-1">
          {
            image?.slice(0, 3).map((image, index) =>
              !image ? null : image.type === 'image' ?
                // Phones: one picture is a 4:3 frame, two or more share a square-ish row; desktop keeps h-80.
                <MotionImage key={index} onClick={() => openImageViewer(index)} frameClassName="w-full rounded-md" className={`w-full cursor-pointer h-80 rounded-md object-cover sm:h-auto ${multi ? 'sm:aspect-[4/5]' : 'sm:aspect-[4/3]'}`} src={image.url} alt="" loading="lazy" decoding="async" />
                : image.type === 'video' ? <video key={index} onClick={() => openImageViewer(index)} autoPlay controls muted loop playsInline className={`w-full h-80 object-cover rounded-md sm:h-auto ${multi ? 'sm:aspect-[4/5]' : 'sm:aspect-video'}`}>
                  <source src={image.url} type="video/mp4" />
                </video> : null
            )
          }
        </div>
        <div>
          {image?.length > 3 ? (
            <div onClick={() => openImageViewer(0)} className="w-[33%] rounded-md h-full bg-black opacity-75 text-3xl text-white text-center absolute top-0 right-0 py-32 cursor-pointer sm:py-0 sm:flex sm:items-center sm:justify-center">+{image.length - 3}</div>
          ) : null}
        </div>
      </div>
      <div className="z-50">
        {isViewerOpen && (
          <ImageViewer
            src={image}
            currentIndex={currentImage}
            onClose={closeImageViewer}
          />
        )}
      </div>
    </div>
  );
};

export default ImageCarousel;