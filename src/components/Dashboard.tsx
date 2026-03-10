import React, { useState, useEffect, useRef } from 'react';
import { User, Capture } from '../types';
import CaptureForm from './CaptureForm';
import { Plus, LogOut, Edit2, Trash2, Search, AlertTriangle, FileDown, Users, UserX, CheckCircle, XCircle, Bell } from 'lucide-react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface DashboardProps {
  user: User;
  token: string;
  onLogout: () => void;
}

export default function Dashboard({ user, token, onLogout }: DashboardProps) {
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCapture, setEditingCapture] = useState<Capture | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<string | undefined>();
  const [saveError, setSaveError] = useState<string | undefined>();
  const [captureToDelete, setCaptureToDelete] = useState<number | null>(null);
  const [isUsersModalOpen, setIsUsersModalOpen] = useState(false);
  const [usersList, setUsersList] = useState<User[]>([]);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [activeAdminTab, setActiveAdminTab] = useState<'users' | 'system'>('users');
  const [isDownloading, setIsDownloading] = useState(false);
  
  const socketRef = useRef<WebSocket | null>(null);

  const fetchCaptures = async () => {
    try {
      const res = await fetch('/api/captures', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setCaptures(data);
      }
    } catch (error) {
      console.error('Failed to fetch captures:', error);
    }
  };

  const fetchUsers = async () => {
    try {
      const res = await fetch('/api/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setUsersList(data);
        const pending = data.filter((u: User) => !u.is_approved).length;
        setPendingApprovalsCount(pending);
      }
    } catch (error) {
      console.error('Failed to fetch users:', error);
    }
  };

  const handleApproveUser = async (id: number) => {
    try {
      const res = await fetch(`/api/users/${id}/approve`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        fetchUsers();
      }
    } catch (error) {
      console.error('Failed to approve user:', error);
    }
  };

  const handleDeleteUser = async (id: number) => {
    try {
      const res = await fetch(`/api/users/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        fetchUsers();
        fetchCaptures(); // Refresh captures as they might have been deleted
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to delete user');
      }
    } catch (error) {
      console.error('Failed to delete user:', error);
    } finally {
      setUserToDelete(null);
    }
  };

  const handleDownloadSource = async () => {
    setIsDownloading(true);
    try {
      const response = await fetch('/api/admin/download-source', {
        headers: { Authorization: `Bearer ${token}` },
      });
      
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'codigo-fuente.zip';
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      } else {
        const data = await response.json();
        alert(data.error || 'Error al descargar el código fuente');
      }
    } catch (error) {
      console.error('Download error:', error);
      alert('Error al conectar con el servidor');
    } finally {
      setIsDownloading(false);
    }
  };

  useEffect(() => {
    fetchCaptures();
    if (user.is_admin) {
      fetchUsers();
    }

    // WebSocket connection
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    const socket = new WebSocket(wsUrl);
    socketRef.current = socket;

    socket.onmessage = (event) => {
      const data = JSON.parse(event.data);
      
      switch (data.type) {
        case 'CAPTURE_CREATED':
          setCaptures(prev => [data.capture, ...prev]);
          break;
        case 'CAPTURE_UPDATED':
          setCaptures(prev => prev.map(c => c.id === data.capture.id ? data.capture : c));
          break;
        case 'CAPTURE_DELETED':
          setCaptures(prev => prev.filter(c => c.id !== data.captureId));
          break;
        case 'NEW_USER_REGISTRATION':
          if (user.is_admin) {
            fetchUsers();
          }
          break;
        case 'USER_APPROVED':
          if (user.is_admin) {
            fetchUsers();
          }
          break;
      }
    };

    socket.onclose = () => {
      console.log('WebSocket connection closed');
    };

    return () => {
      if (socketRef.current) {
        socketRef.current.close();
      }
    };
  }, [token]);

  const handleSave = async (captureData: Partial<Capture>) => {
    setIsSaving(true);
    setDuplicateWarning(undefined);
    setSaveError(undefined);
    
    try {
      const url = editingCapture ? `/api/captures/${editingCapture.id}` : '/api/captures';
      const method = editingCapture ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(captureData),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to save');
      }

      if (data.isDuplicate) {
        setDuplicateWarning('Se han encontrado datos duplicados (referencia, link o teléfono). La captación se ha guardado, pero revisa si ya existía.');
        fetchCaptures();
        // Don't close form immediately to show warning
        setTimeout(() => {
          setIsFormOpen(false);
          setDuplicateWarning(undefined);
          setEditingCapture(null);
        }, 5000);
      } else {
        setIsFormOpen(false);
        setEditingCapture(null);
        fetchCaptures();
      }
    } catch (error: any) {
      setSaveError(error.message);
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDelete = async (id: number) => {
    try {
      const res = await fetch(`/api/captures/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        fetchCaptures();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to delete');
      }
    } catch (error) {
      console.error('Failed to delete capture:', error);
    } finally {
      setCaptureToDelete(null);
    }
  };

  const filteredCaptures = captures.filter(c => 
    c.platform.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.owner_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.ad_reference.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.owner_phone.includes(searchTerm) ||
    c.creator_name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const safeFormatDate = (dateString: string | null | undefined) => {
    if (!dateString) return '-';
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return '-';
      return format(date, "d MMM yyyy", { locale: es });
    } catch (e) {
      return '-';
    }
  };

  const getDuplicateReason = (capture: Capture) => {
    if (!capture.is_duplicate) return "";
    
    const duplicates = captures.filter(c => c.id !== capture.id && (
      (capture.ad_reference && c.ad_reference === capture.ad_reference) ||
      (capture.ad_link && c.ad_link === capture.ad_link) ||
      (capture.owner_phone && c.owner_phone === capture.owner_phone)
    ));
    
    if (duplicates.length === 0) return "Posible duplicado (no se encontraron coincidencias exactas en la vista actual)";
    
    const reasons: string[] = [];
    const dupRefs = duplicates.filter(c => capture.ad_reference && c.ad_reference === capture.ad_reference);
    const dupLinks = duplicates.filter(c => capture.ad_link && c.ad_link === capture.ad_link);
    const dupPhones = duplicates.filter(c => capture.owner_phone && c.owner_phone === capture.owner_phone);
    
    if (dupRefs.length > 0) reasons.push(`Referencia duplicada`);
    if (dupLinks.length > 0) reasons.push(`Link duplicado`);
    if (dupPhones.length > 0) reasons.push(`Teléfono duplicado`);
    
    return reasons.join('\n');
  };

  const exportToPDF = () => {
    const doc = new jsPDF('landscape');
    
    // Add logo if possible
    const img = new Image();
    img.src = '/logo.png';
    
    const addContent = () => {
      doc.setFontSize(18);
      doc.text('Registro de Captaciones', 45, 18);
      doc.setFontSize(10);
      doc.text(`Generado el: ${format(new Date(), "d 'de' MMMM 'de' yyyy, HH:mm", { locale: es })}`, 45, 24);

      const tableData = filteredCaptures.map(c => [
        c.creator_name,
        c.platform,
        c.ad_reference,
        c.owner_name || '-',
        c.owner_phone || '-',
        safeFormatDate(c.created_at),
        c.follow_up_1 || '-',
        c.follow_up_2 || '-'
      ]);

      autoTable(doc, {
        head: [['Creador', 'Plataforma', 'Referencia', 'Propietario', 'Teléfono', 'Fecha', 'Seguimiento 1', 'Seguimiento 2']],
        body: tableData,
        startY: 35,
        styles: { fontSize: 8, cellPadding: 3 },
        headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          6: { cellWidth: 40 },
          7: { cellWidth: 40 }
        }
      });

      doc.save('captaciones.pdf');
    };

    img.onload = () => {
      // Draw logo (x, y, width, height)
      doc.addImage(img, 'PNG', 14, 10, 25, 20);
      addContent();
    };

    img.onerror = () => {
      // If logo fails to load, generate PDF without it
      addContent();
    };
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      <nav className="bg-white shadow-sm border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center">
              <div className="w-10 h-10 mr-3 flex items-center justify-center">
                <img 
                  src="/logo.png" 
                  alt="Logo de la empresa" 
                  className="max-w-full max-h-full object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    if (e.currentTarget.nextElementSibling) {
                      (e.currentTarget.nextElementSibling as HTMLElement).style.display = 'flex';
                    }
                  }} 
                />
                <div className="w-8 h-8 bg-indigo-600 rounded-lg hidden items-center justify-center shadow-md shadow-indigo-200">
                  <span className="text-white font-bold text-lg">C</span>
                </div>
              </div>
              <h1 className="text-xl font-bold text-slate-800 tracking-tight">Sistema de Captaciones</h1>
            </div>
            <div className="flex items-center space-x-4">
              {user.is_admin && (
                <button
                  onClick={() => setIsUsersModalOpen(true)}
                  className="relative inline-flex items-center px-3 py-2 border border-slate-200 text-sm font-medium rounded-lg text-indigo-600 bg-white hover:bg-indigo-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-all shadow-sm"
                >
                  <Users size={16} className="mr-2" />
                  Usuarios
                  {pendingApprovalsCount > 0 && (
                    <span className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white ring-2 ring-white animate-pulse">
                      {pendingApprovalsCount}
                    </span>
                  )}
                </button>
              )}
              <span className="text-slate-600 text-sm">Hola, <strong className="text-slate-900">{user.username}</strong></span>
              <button
                onClick={onLogout}
                className="inline-flex items-center px-3 py-2 border border-slate-200 text-sm font-medium rounded-lg text-slate-600 bg-white hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-all shadow-sm"
              >
                <LogOut size={16} className="mr-2" />
                Salir
              </button>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto py-8 sm:px-6 lg:px-8">
        <div className="px-4 sm:px-0">
          <div className="flex flex-col md:flex-row justify-between items-center mb-8 space-y-4 md:space-y-0">
            <div className="relative w-full md:w-96 group">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search size={18} className="text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
              </div>
              <input
                type="text"
                placeholder="Buscar por plataforma, propietario, ref, teléfono..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="block w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-xl leading-5 bg-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm shadow-sm transition-all"
              />
            </div>
            <div className="flex space-x-3 w-full md:w-auto">
              <button
                onClick={exportToPDF}
                className="flex-1 md:flex-none inline-flex justify-center items-center px-4 py-2.5 border border-slate-300 text-sm font-medium rounded-xl shadow-sm text-slate-700 bg-white hover:bg-slate-50 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-all"
              >
                <FileDown size={18} className="mr-2" />
                Exportar PDF
              </button>
              <button
                onClick={() => {
                  setEditingCapture(null);
                  setIsFormOpen(true);
                }}
                className="flex-1 md:flex-none inline-flex justify-center items-center px-4 py-2.5 border border-transparent text-sm font-medium rounded-xl shadow-md shadow-indigo-200 text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-all"
              >
                <Plus size={18} className="mr-2" />
                Nueva Captación
              </button>
            </div>
          </div>

          <div className="flex flex-col">
            <div className="-my-2 sm:-mx-6 lg:-mx-8">
              <div className="py-2 align-middle inline-block min-w-full sm:px-6 lg:px-8">
                <div className="shadow-sm border border-slate-200 sm:rounded-2xl bg-white">
                  <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50/80 backdrop-blur-sm sm:rounded-t-2xl">
                      <tr>
                        <th scope="col" className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Creador</th>
                        <th scope="col" className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Plataforma / Ref</th>
                        <th scope="col" className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Propietario</th>
                        <th scope="col" className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Fechas</th>
                        <th scope="col" className="px-6 py-4 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Seguimiento</th>
                        <th scope="col" className="relative px-6 py-4"><span className="sr-only">Acciones</span></th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-100">
                      {filteredCaptures.map((capture) => (
                        <tr key={capture.id} className={`transition-colors ${capture.is_captured ? 'bg-green-50/80 hover:bg-green-100/80' : capture.do_not_disturb ? 'bg-red-50/80 hover:bg-red-100/80' : capture.is_duplicate ? 'bg-amber-50/50 hover:bg-amber-50' : 'hover:bg-slate-50/80'}`}>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm font-medium text-slate-900 flex items-center">
                              <div 
                                className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mr-2 text-white shadow-sm"
                                style={{ backgroundColor: capture.creator_color || '#6366f1' }}
                              >
                                {capture.creator_name.charAt(0).toUpperCase()}
                              </div>
                              {capture.creator_name}
                              {capture.is_duplicate && (
                                <div className="relative group ml-2 flex items-center">
                                  <AlertTriangle size={16} className="text-amber-500 cursor-help drop-shadow-sm" />
                                  <div className="absolute bottom-full left-0 mb-2 hidden group-hover:block w-auto min-w-[200px] max-w-sm p-3 bg-slate-800 text-white text-xs rounded-lg shadow-xl z-50 whitespace-pre-wrap text-left leading-relaxed border border-slate-700">
                                    {getDuplicateReason(capture)}
                                    <div className="absolute top-full left-2 border-4 border-transparent border-t-slate-800"></div>
                                  </div>
                                </div>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 mt-1.5 font-medium">
                              {safeFormatDate(capture.created_at)}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 mb-1.5 border border-indigo-100">
                              {capture.platform}
                            </div>
                            <div className="text-sm text-slate-600 font-medium">{capture.ad_reference}</div>
                            {capture.ad_link && (
                              <a href={capture.ad_link} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-600 hover:text-indigo-800 font-medium mt-1 inline-block transition-colors">
                                Ver anuncio →
                              </a>
                            )}
                          </td>
                          <td className="px-6 py-4">
                            <div className="text-sm text-slate-900 font-medium">{capture.owner_name || '-'}</div>
                            <div className="text-sm text-slate-600">{capture.owner_phone || '-'}</div>
                            <div className="text-xs text-slate-400 mt-1.5 bg-slate-100 inline-block px-2 py-0.5 rounded">{capture.contact_method || 'Sin método'}</div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-xs text-slate-600">
                              <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Anuncio:</span> <br/>{safeFormatDate(capture.ad_creation_date)}
                            </div>
                            <div className="text-xs text-slate-600 mt-2">
                              <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Contacto:</span> <br/>{safeFormatDate(capture.contact_date)}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="text-xs text-slate-700 truncate max-w-xs" title={capture.observations}>
                              <span className="font-semibold text-slate-500">Obs:</span> {capture.observations || '-'}
                            </div>
                            <div className="text-xs text-slate-600 mt-1.5 truncate max-w-xs" title={capture.follow_up_1}>
                              <span className="font-semibold text-slate-500">Seg 1:</span> {capture.follow_up_1 || '-'}
                            </div>
                            <div className="text-xs text-slate-600 mt-1.5 truncate max-w-xs" title={capture.follow_up_2}>
                              <span className="font-semibold text-slate-500">Seg 2:</span> {capture.follow_up_2 || '-'}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                            {(capture.user_id === user.id || user.is_admin) && (
                              <div className="flex justify-end space-x-3 opacity-0 group-hover:opacity-100 transition-opacity" style={{opacity: 1}}>
                                <button
                                  onClick={() => {
                                    setEditingCapture(capture);
                                    setIsFormOpen(true);
                                  }}
                                  className="text-slate-400 hover:text-indigo-600 transition-colors p-1.5 hover:bg-indigo-50 rounded-lg"
                                  title="Editar"
                                >
                                  <Edit2 size={18} />
                                </button>
                                <button
                                  onClick={() => setCaptureToDelete(capture.id)}
                                  className="text-slate-400 hover:text-red-600 transition-colors p-1.5 hover:bg-red-50 rounded-lg"
                                  title="Eliminar"
                                >
                                  <Trash2 size={18} />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                      {filteredCaptures.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-6 py-16 text-center">
                            <div className="flex flex-col items-center justify-center text-slate-500">
                              <Search size={32} className="text-slate-300 mb-3" />
                              <p className="text-base font-medium text-slate-900">No se encontraron captaciones</p>
                              <p className="text-sm mt-1">Intenta con otros términos de búsqueda o crea una nueva.</p>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {isFormOpen && (
        <CaptureForm
          initialData={editingCapture}
          onSave={handleSave}
          onCancel={() => {
            setIsFormOpen(false);
            setEditingCapture(null);
            setDuplicateWarning(undefined);
            setSaveError(undefined);
          }}
          isSaving={isSaving}
          duplicateWarning={duplicateWarning}
          saveError={saveError}
        />
      )}

      {captureToDelete && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity">
          <div className="bg-white p-6 rounded-2xl shadow-2xl max-w-sm w-full transform transition-all">
            <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mb-4">
              <Trash2 size={24} className="text-red-600" />
            </div>
            <h3 className="text-xl font-bold mb-2 text-slate-900">Eliminar captación</h3>
            <p className="mb-6 text-slate-500 text-sm leading-relaxed">¿Estás seguro de que quieres eliminar esta captación? Esta acción no se puede deshacer y los datos se perderán permanentemente.</p>
            <div className="flex justify-end space-x-3">
              <button 
                onClick={() => setCaptureToDelete(null)}
                className="px-4 py-2.5 text-slate-600 hover:bg-slate-100 rounded-xl font-medium transition-colors"
              >
                Cancelar
              </button>
              <button 
                onClick={() => confirmDelete(captureToDelete)}
                className="px-4 py-2.5 bg-red-600 text-white rounded-xl hover:bg-red-700 font-medium shadow-sm shadow-red-200 transition-colors"
              >
                Sí, eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {isUsersModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[80vh] flex flex-col overflow-hidden transform transition-all">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h3 className="text-xl font-bold text-slate-900 flex items-center">
                <Users className="mr-2 text-indigo-600" size={20} />
                Administración
              </h3>
              <button 
                onClick={() => setIsUsersModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <Plus size={24} className="rotate-45" />
              </button>
            </div>
            
            <div className="flex border-b border-slate-100 bg-slate-50/30">
              <button
                onClick={() => setActiveAdminTab('users')}
                className={`flex-1 py-3 text-sm font-medium transition-colors border-b-2 ${activeAdminTab === 'users' ? 'border-indigo-600 text-indigo-600 bg-white' : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'}`}
              >
                Usuarios
                {pendingApprovalsCount > 0 && (
                  <span className="ml-2 px-1.5 py-0.5 rounded-full bg-red-100 text-red-600 text-[10px] font-bold">
                    {pendingApprovalsCount}
                  </span>
                )}
              </button>
              <button
                onClick={() => setActiveAdminTab('system')}
                className={`flex-1 py-3 text-sm font-medium transition-colors border-b-2 ${activeAdminTab === 'system' ? 'border-indigo-600 text-indigo-600 bg-white' : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'}`}
              >
                Sistema
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {activeAdminTab === 'users' ? (
                <div className="space-y-3">
                  {usersList.map((u) => (
                    <div key={u.id} className={`flex items-center justify-between p-4 rounded-xl border transition-colors group ${!u.is_approved ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-100 hover:border-indigo-200'}`}>
                      <div className="flex items-center">
                        <div 
                          className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold shadow-sm"
                          style={{ backgroundColor: u.color || '#6366f1' }}
                        >
                          {u.username.charAt(0).toUpperCase()}
                        </div>
                        <div className="ml-3">
                          <p className="text-sm font-bold text-slate-900 flex items-center">
                            {u.username}
                            {!u.is_approved && (
                              <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 uppercase tracking-wider">
                                Pendiente
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500">
                            {u.is_admin ? 'Administrador' : 'Usuario estándar'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center space-x-2">
                        {!u.is_approved && (
                          <button
                            onClick={() => handleApproveUser(u.id)}
                            className="p-2 text-green-600 hover:bg-green-100 rounded-lg transition-all"
                            title="Aprobar usuario"
                          >
                            <CheckCircle size={20} />
                          </button>
                        )}
                        {u.id !== user.id && (
                          <button
                            onClick={() => setUserToDelete(u)}
                            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all opacity-0 group-hover:opacity-100"
                            title="Eliminar usuario"
                          >
                            <UserX size={20} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100">
                    <h4 className="text-sm font-bold text-slate-900 mb-2 flex items-center">
                      <FileDown className="mr-2 text-indigo-600" size={18} />
                      Exportar Código Fuente
                    </h4>
                    <p className="text-xs text-slate-500 mb-4 leading-relaxed">
                      Descarga un archivo comprimido (.zip) con todo el código fuente de la aplicación (excluyendo dependencias y base de datos). 
                      Este archivo puede ser utilizado para subir el proyecto a GitHub o para realizar copias de seguridad manuales.
                    </p>
                    <button
                      onClick={handleDownloadSource}
                      disabled={isDownloading}
                      className={`w-full flex items-center justify-center px-4 py-3 rounded-xl font-medium transition-all shadow-sm ${
                        isDownloading 
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
                          : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-100'
                      }`}
                    >
                      {isDownloading ? (
                        <>
                          <div className="w-4 h-4 border-2 border-slate-300 border-t-slate-600 rounded-full animate-spin mr-2"></div>
                          Preparando descarga...
                        </>
                      ) : (
                        <>
                          <FileDown size={18} className="mr-2" />
                          Descargar código fuente (.zip)
                        </>
                      )}
                    </button>
                  </div>
                  
                  <div className="bg-indigo-50 p-4 rounded-xl border border-indigo-100">
                    <p className="text-[11px] text-indigo-700 flex items-start">
                      <AlertTriangle size={14} className="mr-2 mt-0.5 flex-shrink-0" />
                      <span>
                        <strong>Nota:</strong> La descarga no incluye la carpeta <code>node_modules</code> ni el archivo <code>captaciones.db</code> para mantener un tamaño ligero.
                      </span>
                    </p>
                  </div>
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex justify-end">
              <button 
                onClick={() => setIsUsersModalOpen(false)}
                className="px-6 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 font-medium shadow-md shadow-indigo-100 transition-all"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {userToDelete && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md flex items-center justify-center z-[60] p-4">
          <div className="bg-white p-6 rounded-2xl shadow-2xl max-w-sm w-full border border-red-100">
            <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mb-4">
              <UserX size={24} className="text-red-600" />
            </div>
            <h3 className="text-xl font-bold mb-2 text-slate-900">¿Eliminar usuario?</h3>
            <p className="mb-6 text-slate-500 text-sm leading-relaxed">
              Estás a punto de eliminar a <strong className="text-slate-900">{userToDelete.username}</strong>. 
              Todas sus captaciones también serán eliminadas. Esta acción es irreversible.
            </p>
            <div className="flex justify-end space-x-3">
              <button 
                onClick={() => setUserToDelete(null)}
                className="px-4 py-2.5 text-slate-600 hover:bg-slate-100 rounded-xl font-medium transition-colors"
              >
                Cancelar
              </button>
              <button 
                onClick={() => handleDeleteUser(userToDelete.id)}
                className="px-4 py-2.5 bg-red-600 text-white rounded-xl hover:bg-red-700 font-medium shadow-lg shadow-red-200 transition-all"
              >
                Eliminar usuario
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
