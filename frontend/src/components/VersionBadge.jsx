/* global __APP_VERSION__, __GIT_HASH__, __BUILD_DATE__ */
/**
 * Sol alt köşede sabit sürüm rozeti.
 * __APP_VERSION__, __GIT_HASH__, __BUILD_DATE__ vite.config.js'te define ediliyor.
 * Her push'tan sonra build yapıldığında git hash değişir → rozet de değişir.
 */
const VersionBadge = () => {
  const version = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';
  const hash = typeof __GIT_HASH__ !== 'undefined' ? __GIT_HASH__ : 'dev';
  const date = typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : '';

  return (
    <div
      className="fixed bottom-2 left-2 z-[9998] pointer-events-none select-none"
      aria-hidden="true"
    >
      <div className="font-mono text-[10px] leading-none text-gray-400/70 dark:text-gray-500/70 bg-white/40 dark:bg-black/30 backdrop-blur-sm px-1.5 py-1 rounded">
        v{version} · {hash} · {date}
      </div>
    </div>
  );
};

export default VersionBadge;
