import { X } from 'lucide-react';
import { BASE_API_URL } from '../../../config/api';

const ImageViewer = ({ showImageViewer, currentImage, imageList, currentImageIndex, setShowImageViewer, setCurrentImageIndex, setCurrentImage, downloadFile, token }) => {
  if (!showImageViewer || !currentImage) return null;

  return (
    <div
      className="fixed inset-0 z-[10002] bg-black/95 flex items-center justify-center"
      onClick={() => setShowImageViewer(false)}
    >
      <div className="relative w-full h-full flex items-center justify-center">
        {/* Close Button */}
        <button
          onClick={() => setShowImageViewer(false)}
          className="absolute top-4 right-4 z-10 p-2 rounded-full bg-black/50 hover:bg-black/70 text-white transition-colors"
        >
          <X className="w-6 h-6" />
        </button>

        {/* Download Button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            downloadFile(currentImage.file_id, currentImage.original_name || currentImage.file_name || 'resim.jpg');
          }}
          className="absolute top-4 right-16 z-10 p-2 rounded-full bg-black/50 hover:bg-black/70 text-white transition-colors"
          title="İndir"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
        </button>

        {/* Previous Button */}
        {imageList.length > 1 && currentImageIndex > 0 && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              const newIndex = currentImageIndex - 1;
              setCurrentImageIndex(newIndex);
              setCurrentImage(imageList[newIndex]);
            }}
            className="absolute left-4 z-10 p-3 rounded-full bg-black/50 hover:bg-black/70 text-white transition-colors"
          >
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
        )}

        {/* Next Button */}
        {imageList.length > 1 && currentImageIndex < imageList.length - 1 && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              const newIndex = currentImageIndex + 1;
              setCurrentImageIndex(newIndex);
              setCurrentImage(imageList[newIndex]);
            }}
            className="absolute right-4 z-10 p-3 rounded-full bg-black/50 hover:bg-black/70 text-white transition-colors"
          >
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        )}

        {/* Image */}
        <img
          src={`${BASE_API_URL}/api/messages/file/${currentImage.file_id}?token=${token}`}
          alt="Tam Boyut"
          className="max-w-[90%] max-h-[90%] object-contain"
          onClick={(e) => e.stopPropagation()}
        />

        {/* Image Counter */}
        {imageList.length > 1 && (
          <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 px-4 py-2 rounded-full bg-black/50 text-white text-sm">
            {currentImageIndex + 1} / {imageList.length}
          </div>
        )}

        {/* Image Info */}
        <div className="absolute bottom-4 left-4 px-4 py-2 rounded-lg bg-black/50 text-white text-sm">
          <div>📅 {new Date(currentImage.zaman).toLocaleString('tr-TR')}</div>
        </div>
      </div>
    </div>
  );
};

export default ImageViewer;
