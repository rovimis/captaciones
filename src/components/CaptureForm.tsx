import React, { useState, useEffect } from 'react';
import { Capture } from '../types';
import { X, AlertTriangle } from 'lucide-react';

interface CaptureFormProps {
  initialData?: Capture | null;
  onSave: (capture: Partial<Capture>) => void;
  onCancel: () => void;
  isSaving: boolean;
  duplicateWarning?: string;
  saveError?: string;
}

export default function CaptureForm({ initialData, onSave, onCancel, isSaving, duplicateWarning, saveError }: CaptureFormProps) {
  const [formData, setFormData] = useState<Partial<Capture>>({
    platform: '',
    ad_reference: '',
    ad_link: '',
    owner_name: '',
    owner_phone: '',
    contact_method: '',
    ad_creation_date: '',
    contact_date: '',
    observations: '',
    follow_up_1: '',
    follow_up_2: '',
  });

  useEffect(() => {
    if (initialData) {
      const sanitizedData = { ...initialData };
      // Ensure no null values for controlled inputs
      Object.keys(sanitizedData).forEach(key => {
        if (sanitizedData[key as keyof Capture] === null) {
          (sanitizedData as any)[key] = '';
        }
      });
      setFormData(sanitizedData);
    }
  }, [initialData]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    
    if (name === 'follow_up_1' || name === 'follow_up_2') {
      const today = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
      const prefix = `[${today}] `;
      
      const previousValue = formData[name as keyof typeof formData] as string || '';
      
      // If the field was empty and the user just typed something
      if (previousValue === '' && value.length > 0) {
        setFormData(prev => ({ ...prev, [name]: prefix + value }));
        return;
      }
      
      // If there is existing text, and the user is adding a new line
      if (value.length > previousValue.length && value.endsWith('\n')) {
        setFormData(prev => ({ ...prev, [name]: value + prefix }));
        return;
      }
    }
    
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleCheckboxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, checked } = e.target;
    setFormData(prev => ({ ...prev, [name]: checked }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm overflow-y-auto h-full w-full z-50 flex items-center justify-center p-4 transition-opacity">
      <div className="relative p-8 bg-white w-full max-w-3xl m-auto rounded-2xl shadow-2xl transform transition-all">
        <div className="flex justify-between items-center mb-6">
          <h3 className="text-2xl font-bold text-slate-900 tracking-tight">
            {initialData ? 'Editar Captación' : 'Nueva Captación'}
          </h3>
          <button onClick={onCancel} className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 p-2 rounded-full transition-colors">
            <X size={24} />
          </button>
        </div>

        {duplicateWarning && (
          <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 flex items-start">
            <AlertTriangle className="mr-3 mt-0.5 flex-shrink-0" size={20} />
            <div>
              <p className="font-bold text-sm">¡Aviso de Duplicidad!</p>
              <p className="text-sm mt-1">{duplicateWarning}</p>
            </div>
          </div>
        )}

        {saveError && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 flex items-start">
            <div className="mr-3 mt-0.5 flex-shrink-0 w-5 h-5 bg-red-100 rounded-full flex items-center justify-center font-bold text-red-600 text-xs">!</div>
            <div>
              <p className="font-bold text-sm">Error</p>
              <p className="text-sm mt-1">{saveError}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Plataforma</label>
              <input
                type="text"
                name="platform"
                required
                value={formData.platform || ''}
                onChange={handleChange}
                className="block w-full rounded-xl border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2.5 border transition-colors"
                placeholder="Ej. Idealista, Fotocasa..."
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Referencia del Anuncio</label>
              <input
                type="text"
                name="ad_reference"
                value={formData.ad_reference || ''}
                onChange={handleChange}
                className="block w-full rounded-xl border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2.5 border transition-colors"
                placeholder="Ref. 123456"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Link del Anuncio</label>
              <input
                type="url"
                name="ad_link"
                value={formData.ad_link || ''}
                onChange={handleChange}
                className="block w-full rounded-xl border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2.5 border transition-colors"
                placeholder="https://..."
              />
            </div>
            
            <div className="md:col-span-2 border-t border-slate-100 pt-5 mt-2">
              <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4">Datos del Propietario</h4>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Nombre del Propietario</label>
              <input
                type="text"
                name="owner_name"
                value={formData.owner_name || ''}
                onChange={handleChange}
                className="block w-full rounded-xl border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2.5 border transition-colors"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Teléfono del Propietario</label>
              <input
                type="tel"
                name="owner_phone"
                value={formData.owner_phone || ''}
                onChange={handleChange}
                className="block w-full rounded-xl border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2.5 border transition-colors"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Método Utilizado</label>
              <select
                name="contact_method"
                value={formData.contact_method || ''}
                onChange={handleChange}
                className="block w-full rounded-xl border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2.5 border transition-colors bg-white"
              >
                <option value="">Seleccionar...</option>
                <option value="Teléfono">Teléfono</option>
                <option value="Correo">Correo</option>
                <option value="Plataforma">Plataforma</option>
                <option value="WhatsApp">WhatsApp</option>
                <option value="Otro">Otro</option>
              </select>
            </div>

            <div className="md:col-span-2 border-t border-slate-100 pt-5 mt-2">
              <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4">Fechas y Seguimiento</h4>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Fecha Creación Anuncio</label>
              <input
                type="date"
                name="ad_creation_date"
                value={formData.ad_creation_date || ''}
                onChange={handleChange}
                className="block w-full rounded-xl border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2.5 border transition-colors"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Fecha de Contacto</label>
              <input
                type="date"
                name="contact_date"
                value={formData.contact_date || ''}
                onChange={handleChange}
                className="block w-full rounded-xl border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2.5 border transition-colors"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Observaciones</label>
              <textarea
                name="observations"
                rows={3}
                value={formData.observations || ''}
                onChange={handleChange}
                className="block w-full rounded-xl border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2.5 border transition-colors"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Seguimiento 1</label>
              <textarea
                name="follow_up_1"
                rows={3}
                value={formData.follow_up_1 || ''}
                onChange={handleChange}
                className="block w-full rounded-xl border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2.5 border transition-colors"
                placeholder="Añade un seguimiento (pulsa Enter para nueva línea con fecha)"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Seguimiento 2</label>
              <textarea
                name="follow_up_2"
                rows={3}
                value={formData.follow_up_2 || ''}
                onChange={handleChange}
                className="block w-full rounded-xl border-slate-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm p-2.5 border transition-colors"
                placeholder="Añade un seguimiento (pulsa Enter para nueva línea con fecha)"
              />
            </div>

            <div className="md:col-span-2 border-t border-slate-100 pt-5 mt-2">
              <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4">Estado de la Captación</h4>
              <div className="flex flex-col sm:flex-row gap-4">
                <label className="flex items-center p-3 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50 transition-colors flex-1">
                  <input
                    type="checkbox"
                    name="is_captured"
                    checked={!!formData.is_captured}
                    onChange={handleCheckboxChange}
                    className="h-5 w-5 text-green-600 focus:ring-green-500 border-gray-300 rounded"
                  />
                  <span className="ml-3 text-sm font-medium text-slate-900">Propiedad Captada</span>
                </label>
                <label className="flex items-center p-3 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50 transition-colors flex-1">
                  <input
                    type="checkbox"
                    name="do_not_disturb"
                    checked={!!formData.do_not_disturb}
                    onChange={handleCheckboxChange}
                    className="h-5 w-5 text-red-600 focus:ring-red-500 border-gray-300 rounded"
                  />
                  <span className="ml-3 text-sm font-medium text-slate-900">No molestar más</span>
                </label>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-100 flex justify-end space-x-3">
            <button
              type="button"
              onClick={onCancel}
              className="px-5 py-2.5 border border-slate-300 rounded-xl shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 border border-transparent rounded-xl shadow-sm shadow-indigo-200 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 transition-colors"
            >
              {isSaving ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
