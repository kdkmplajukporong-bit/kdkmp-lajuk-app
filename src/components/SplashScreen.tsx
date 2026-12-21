import React from 'react';

export const SplashScreen: React.FC = () => {
  return (
    <div
      role="status"
      aria-label="Memuat aplikasi KDKMP Glagaharum"
      className="fixed inset-0 z-[100] bg-white flex flex-col items-center justify-center px-6 text-center"
    >
      <div className="w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center mb-6">
        <img
          src="/logo-kdkmp.png"
          alt="Logo KDKMP Glagaharum"
          className="w-full h-full object-contain rounded-full select-none"
          draggable={false}
        />
      </div>

      <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
        Koperasi Desa Merah Putih
      </h1>
      <p className="text-base sm:text-lg font-bold text-red-600 mt-1">
        Glagaharum
      </p>

      <div
        aria-hidden="true"
        className="mt-7 w-7 h-7 rounded-full border-[3px] border-red-100 border-t-red-600 animate-spin"
      />
    </div>
  );
};
