import { useState, useEffect } from 'react';

export const useImageViewer = () => {
  const [showImageViewer, setShowImageViewer] = useState(false);
  const [currentImage, setCurrentImage] = useState(null);
  const [imageList, setImageList] = useState([]);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!showImageViewer) return;

      if (e.key === 'Escape') {
        setShowImageViewer(false);
      } else if (e.key === 'ArrowLeft' && currentImageIndex > 0) {
        const newIndex = currentImageIndex - 1;
        setCurrentImageIndex(newIndex);
        setCurrentImage(imageList[newIndex]);
      } else if (e.key === 'ArrowRight' && currentImageIndex < imageList.length - 1) {
        const newIndex = currentImageIndex + 1;
        setCurrentImageIndex(newIndex);
        setCurrentImage(imageList[newIndex]);
      }
    };

    if (showImageViewer) {
      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    }
  }, [showImageViewer, currentImageIndex, imageList]);

  const openImageViewer = (images, fileId) => {
    const index = images.findIndex(m => m.file_id === fileId);
    setImageList(images);
    setCurrentImageIndex(index >= 0 ? index : 0);
    setCurrentImage(images[index >= 0 ? index : 0]);
    setShowImageViewer(true);
  };

  return {
    showImageViewer,
    setShowImageViewer,
    currentImage,
    setCurrentImage,
    imageList,
    currentImageIndex,
    setCurrentImageIndex,
    openImageViewer,
  };
};
