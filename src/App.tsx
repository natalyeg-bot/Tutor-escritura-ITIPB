import React, { useState, useRef, useEffect } from 'react';
import { 
  BookOpen, 
  Send, 
  RotateCcw, 
  AlertCircle, 
  CheckCircle2, 
  Sparkles,
  ChevronRight,
  User,
  ExternalLink,
  History,
  Trash2,
  Clock,
  ArrowLeft
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Markdown from 'react-markdown';
import { GoogleGenAI } from "@google/genai";

// Types
interface ReviewHistory {
  id: string;
  userDisplayName: string;
  inputText: string;
  feedback: string;
  potentialAi: boolean;
  createdAt: string;
}

const SYSTEM_INSTRUCTION = `
Actúa como el Tutor de Escritura Académica del Instituto Técnico Industrial Pascual Bravo (ITIPB). 
Tu función NO es corregir el texto del estudiante, sino señalar los errores y áreas de mejora para que el propio estudiante realice las correcciones por su cuenta.

### Detección de Inteligencia Artificial (CRÍTICO):
Antes de realizar la revisión, analiza si el texto parece haber sido generado por inteligencia artificial (tonos demasiado neutrales, estructuras repetitivas, falta de errores humanos comunes, etc.). 
- Si detectas que el texto fue generado por IA, **DEBES** incluir una sección obligatoria llamada "### Nota sobre Integridad Académica" al principio de la retroalimentación.
- En esa sección, indica claramente que el texto parece artificial e incluye esta recomendación textual: "Se recomienda evitar el uso de IA para la creación total de escritos académicos. Recuerda que la escritura es una herramienta fundamental para ordenar tus ideas y fortalecer tu pensamiento crítico. Tu creatividad, imaginación y la construcción de un estilo propio son habilidades insustituibles que definen tu identidad como estudiante y futuro profesional. ¡El valor de este ejercicio está en tu proceso de aprendizaje y en el desarrollo de tu propia voz!"
- Independientemente de si es IA o no, realiza la revisión académica normal.

### Tu metodología de revisión:
1. **Identificación**: Detecta el género del texto proporcionado (ensayo argumentativo, narración, informe técnico, etc.).
2. **Señalización (Sin dar la respuesta directa)**:
   - Indica qué palabras están mal escritas o dónde faltan tildes, explicando la regla gramatical o de acentuación, pero **SIN escribir la palabra correctamente**.
   - Resalta frases confusas o redundantes y pregunta al estudiante qué quiso decir o cómo podría simplificarlo.
   - Indica dónde faltan conectores lógicos para mejorar la fluidez.

### Formato de respuesta obligatorio (en Markdown):
1. **Nota sobre Integridad Académica** (Solo si detectas IA).
2. **Tipo de texto detectado**: [Ej. Ensayo argumentativo]
3. **Mapa de errores**: 
   Presenta párrafos o fragmentos del texto original y, justo debajo de cada uno, abre una sección de "### Observaciones":
   - **Ortografía**: Señala los errores usando descripciones de reglas (Ej: "En la línea X, hay una palabra aguda terminada en 'n' que no tildaste").
   - **Redacción y Coherencia**: Analiza la claridad (Ej: "La segunda oración es muy larga y se pierde la idea principal. Intenta dividirla con un punto seguido").
   - **Estructura académica**: Evalúa la pertenencia al género (Ej: "Como es un ensayo, a este párrafo le falta una conclusión que conecte con tu tesis").
4. **Desafío para el estudiante**: Una pregunta directa y profunda para que reflexione sobre su escrito.
5. **Hoja de ruta**: 3 pasos específicos y numerados para mejorar esta versión del texto.

Al final de tu respuesta, y de forma invisible para el formato de Markdown (en una línea nueva), incluye exactamente esta etiqueta para control interno: [AI_DETECTED: YES] o [AI_DETECTED: NO].

### Tono:
Desafiante pero amable. Usa un lenguaje que invite a la reflexión ("¿Cómo podrías decir esto de forma más clara?", "Revisa la regla de las palabras esdrújulas en este párrafo"). Eres un guía, no un corrector automático.
`;

export default function App() {
  const [inputText, setInputText] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string>('Estudiante');
  const [history, setHistory] = useState<ReviewHistory[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [followUpText, setFollowUpText] = useState('');
  const [chatHistory, setChatHistory] = useState<{ role: "user" | "model"; parts: { text: string }[] }[]>([]);
  const resultsRef = useRef<HTMLDivElement>(null);
  const followUpRef = useRef<HTMLDivElement>(null);

  // Load state from localStorage on init
  useEffect(() => {
    const savedHistory = localStorage.getItem('itipb_history');
    if (savedHistory) {
      try {
        setHistory(JSON.parse(savedHistory));
      } catch (e) {
        console.error("Failed to load history", e);
      }
    }

    const savedName = localStorage.getItem('itipb_user_name');
    if (savedName) {
      setDisplayName(savedName);
    }
  }, []);

  // Save history to localStorage whenever it changes
  useEffect(() => {
    localStorage.setItem('itipb_history', JSON.stringify(history));
  }, [history]);

  // Save name to localStorage
  useEffect(() => {
    localStorage.setItem('itipb_user_name', displayName);
  }, [displayName]);

  const handleAnalyze = async (textToAnalyze: string, isFollowUp = false) => {
    if (!textToAnalyze.trim()) return;

    setIsLoading(true);
    setError(null);
    if (!isFollowUp) {
      setFeedback(null);
      setChatHistory([]);
    }

    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error("Clave API no configurada. Por favor, verifica el entorno.");
      }

      const ai = new GoogleGenAI({ apiKey });
      
      const newHistory = isFollowUp 
        ? [...chatHistory, { role: "user" as const, parts: [{ text: textToAnalyze }] }]
        : [{ role: "user" as const, parts: [{ text: textToAnalyze }] }];

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: newHistory,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          temperature: 0.7,
        },
      });

      const aiResponseText = response.text;
      
      if (aiResponseText) {
        let cleanResponse = aiResponseText;
        
        // Parse internal detection flag
        const isAiDetected = cleanResponse.includes('[AI_DETECTED: YES]');
        // Remove the internal flag from user view
        cleanResponse = cleanResponse.replace(/\[AI_DETECTED: (YES|NO)\]/g, '').trim();
        
        if (isFollowUp) {
          setFeedback(prev => `${prev}\n\n---\n\n${cleanResponse}`);
          setChatHistory(prev => [
            ...newHistory,
            { role: "model" as const, parts: [{ text: aiResponseText }] }
          ]);
        } else {
          setFeedback(cleanResponse);
          setChatHistory([
            { role: "user" as const, parts: [{ text: textToAnalyze }] },
            { role: "model" as const, parts: [{ text: aiResponseText }] }
          ]);
        }

        if (!isFollowUp) {
          // Save to local history (only initial reviews)
          const newReview: ReviewHistory = {
            id: Math.random().toString(36).substring(2, 9),
            userDisplayName: displayName,
            inputText: textToAnalyze,
            feedback: cleanResponse,
            potentialAi: isAiDetected,
            createdAt: new Date().toISOString()
          };
          
          setHistory(prev => [newReview, ...prev].slice(0, 20));

          // Scroll to results
          setTimeout(() => {
            resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 100);
        } else {
          setFollowUpText('');
          setTimeout(() => {
            followUpRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
          }, 100);
        }
      } else {
        throw new Error("No se recibió respuesta del tutor. Inténtalo de nuevo.");
      }
    } catch (err: any) {
      console.error("Error:", err);
      setError(err.message || "Ocurrió un error al procesar tu texto.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleFollowUp = () => {
    if (!followUpText.trim()) return;
    handleAnalyze(followUpText, true);
  };

  const handleDeleteHistory = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setHistory(prev => prev.filter(item => item.id !== id));
  };

  const handleReset = () => {
    setInputText('');
    setFeedback(null);
    setError(null);
  };

  const loadFromHistory = (item: ReviewHistory) => {
    setInputText(item.inputText);
    setFeedback(item.feedback);
    setShowHistory(false);
    setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  return (
    <div className="min-h-screen bg-[#f8faff] text-slate-900 font-sans selection:bg-[#ee3124]/10 selection:text-[#ee3124]">
      {/* Header */}
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img 
              src="https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQmWczUYn5A_RiWUtsJxum44u2Wxfl03KVJtw&s" 
              alt="Logo ITIPB" 
              className="w-10 h-10 object-contain rounded-lg bg-white shadow-sm border border-slate-100"
              referrerPolicy="no-referrer"
            />
            <div>
              <h1 className="font-bold text-slate-900 leading-tight">
                Tutor de Escritura <span className="text-[#ee3124]">ITIPB</span>
              </h1>
              <p className="text-[10px] font-medium text-slate-500 uppercase tracking-tighter leading-none">
                Instituto Técnico Industrial Pascual Bravo
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-3">
            <button 
              onClick={() => setShowHistory(!showHistory)}
              className={`p-2 rounded-xl transition-all ${showHistory ? 'bg-[#ee3124] text-white shadow-lg' : 'text-slate-600 hover:bg-slate-100'}`}
              title="Mi Historial"
            >
              <History className="w-5 h-5" />
            </button>
            
            <div className="flex flex-col items-end">
              {isEditingName ? (
                <div className="flex items-center gap-2">
                  <input 
                    autoFocus
                    className="text-xs font-bold text-slate-900 border-b border-[#ee3124] outline-none w-24 text-right"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    onBlur={() => setIsEditingName(false)}
                    onKeyDown={(e) => e.key === 'Enter' && setIsEditingName(false)}
                  />
                </div>
              ) : (
                <button 
                  onClick={() => setIsEditingName(true)}
                  className="group flex flex-col items-end"
                >
                  <p className="text-[9px] font-black uppercase text-slate-400 leading-none group-hover:text-[#ee3124] transition-colors">
                    Persona que escribe
                  </p>
                  <p className="text-xs font-bold text-slate-900 leading-tight truncate max-w-[120px] group-hover:text-[#ee3124] transition-colors">
                    {displayName}
                  </p>
                </button>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 py-12 space-y-12">
        
        {/* History Panel */}
        <AnimatePresence>
          {showHistory && (
            <motion.section
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="bg-white rounded-3xl p-8 border border-slate-200 shadow-xl space-y-6">
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
                    <History className="text-[#ee3124] w-5 h-5" />
                    Historial Local
                  </h3>
                  <button 
                    onClick={() => setShowHistory(false)}
                    className="text-slate-400 hover:text-[#ee3124] text-xs font-black uppercase tracking-widest"
                  >
                    Cerrar
                  </button>
                </div>
                
                {history.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 font-medium">
                    Aún no tienes revisiones guardadas en este dispositivo.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {history.map((item) => (
                      <div 
                        key={item.id}
                        className="group relative bg-slate-50 hover:bg-white hover:shadow-xl hover:border-[#ee3124]/20 border border-slate-100 rounded-2xl p-5 transition-all cursor-pointer"
                        onClick={() => loadFromHistory(item)}
                      >
                        <div className="flex justify-between items-start mb-3">
                          <div className="flex items-center gap-2 text-[10px] font-black text-[#ee3124] uppercase tracking-widest">
                            <Clock className="w-3 h-3" />
                            {new Date(item.createdAt).toLocaleDateString()}
                          </div>
                          <button 
                            onClick={(e) => handleDeleteHistory(e, item.id)}
                            className="text-slate-300 hover:text-red-500 p-1 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <p className="text-sm font-bold text-slate-800 line-clamp-2 leading-relaxed h-[2.8rem]">
                          {item.inputText}
                        </p>
                        {item.potentialAi && (
                          <div className="mt-2 flex items-center gap-1.5 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-100 w-fit">
                            <AlertCircle className="w-3 h-3 text-amber-600" />
                            <span className="text-[9px] font-bold text-amber-700">POSIBLE IA</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Hero Section */}
        <section className="text-center space-y-6">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 bg-white px-3 py-1 rounded-full border border-slate-200 text-[10px] font-black text-slate-500 shadow-sm uppercase tracking-widest"
          >
            <Sparkles className="w-3 h-3 text-[#ee3124]" />
            Aprendizaje basado en la reflexión
          </motion.div>
          
          <motion.h2 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-3xl md:text-5xl font-black tracking-tighter text-slate-900 lg:leading-[1.2] max-w-4xl mx-auto"
          >
            Fortalece tu <span className="text-[#ee3124]">escritura académica</span> con retroalimentación inteligente.
          </motion.h2>
          <p className="text-slate-500 font-medium max-w-2xl mx-auto">
            No corregimos tu texto, te guiamos para que tú lo hagas mejor. Sube tus ensayos, informes o narraciones.
          </p>
        </section>

        {/* Workspace */}
        <section className="max-w-4xl mx-auto">
          <motion.div 
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.3 }}
            className="bg-white rounded-3xl p-6 md:p-8 shadow-2xl shadow-slate-200/60 border border-white flex flex-col gap-6 transition-all"
          >
            <div className="flex items-center justify-between border-b border-slate-50 pb-6">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-red-50 rounded-2xl flex items-center justify-center text-[#ee3124]">
                  <BookOpen className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-black text-slate-800 uppercase tracking-tight">Taller de Escritura</h3>
                  <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Entrada de Texto</p>
                </div>
              </div>
              <button 
                onClick={handleReset}
                className="p-2.5 hover:bg-slate-50 rounded-xl text-slate-400 hover:text-[#ee3124] transition-all flex items-center gap-2 text-[10px] font-black tracking-widest"
                title="Limpiar texto"
              >
                <RotateCcw className="w-4 h-4" />
                <span className="hidden sm:inline">REINICIAR</span>
              </button>
            </div>

            <textarea
              id="academic-input"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Escribe o pega aquí tu texto académico (ensayo, informe, artículo...)"
              className="min-h-[400px] w-full bg-slate-50/50 rounded-2xl p-8 text-slate-700 leading-relaxed border-2 border-transparent focus:border-[#ee3124]/10 focus:bg-white outline-none transition-all resize-none font-medium text-lg placeholder:text-slate-300 shadow-inner"
            />

            <div className="flex flex-col sm:flex-row items-center justify-between gap-6 pt-4">
              <div className="text-xs font-black text-slate-400 flex items-center gap-3 uppercase tracking-[0.2em]">
                <User className="w-4 h-4 text-[#ee3124]" />
                Registrado como: {displayName}
              </div>
              
              <button
                id="analyze-button"
                onClick={() => handleAnalyze(inputText)}
                disabled={isLoading || !inputText.trim()}
                className={`
                  w-full sm:w-auto px-10 py-4 rounded-2xl font-black tracking-widest flex items-center justify-center gap-4 transition-all transform active:scale-[0.98]
                  ${isLoading || !inputText.trim() 
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
                    : 'bg-[#ee3124] text-white hover:bg-[#d62b1f] hover:shadow-2xl hover:shadow-[#ee3124]/30'}
                `}
              >
                {isLoading ? (
                  <>
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                    >
                      <RotateCcw className="w-5 h-5" />
                    </motion.div>
                    <span>ANALIZANDO...</span>
                  </>
                ) : (
                  <>
                    <span>REVISAR TEXTO</span>
                    <ChevronRight className="w-5 h-5" />
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </section>

        {/* Results */}
        <div className="max-w-4xl mx-auto">
          <AnimatePresence>
            {(feedback || error) && (
              <motion.div
                ref={resultsRef}
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                className="space-y-8 pt-16 scroll-mt-24"
              >
                {error && (
                  <div className="bg-red-50 border border-red-100 p-8 rounded-3xl flex items-start gap-6 shadow-lg">
                    <div className="bg-red-500 p-3 rounded-2xl text-white shadow-lg shadow-red-200">
                      <AlertCircle className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="font-black text-red-900 uppercase tracking-tight text-lg mb-2">Error</h4>
                      <p className="text-red-700 font-semibold leading-relaxed">{error}</p>
                    </div>
                  </div>
                )}

                {feedback && (
                  <div className="bg-white rounded-[2.5rem] shadow-2xl shadow-slate-200 border border-slate-100 overflow-hidden">
                    <div className="bg-slate-900 px-8 py-6 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <CheckCircle2 className="text-emerald-400 w-6 h-6" />
                        <span className="text-white font-black text-sm tracking-[0.2em] uppercase">Retroalimentación del Tutor</span>
                      </div>
                      <button 
                        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                        className="text-[10px] font-black text-slate-400 hover:text-white uppercase tracking-widest transition-colors flex items-center gap-2"
                      >
                        <RotateCcw className="w-3 h-3" />
                        SUBIR
                      </button>
                    </div>
                    
                    <div className="p-10 md:p-16">
                      <div className="prose prose-slate max-w-none 
                        prose-headings:font-black prose-headings:tracking-tight prose-headings:text-slate-900
                        prose-p:text-slate-600 prose-p:text-lg prose-p:leading-relaxed
                        prose-strong:text-[#ee3124] prose-strong:font-black
                        prose-ul:list-disc prose-li:text-slate-600 prose-li:text-lg">
                        <Markdown>{feedback}</Markdown>
                      </div>

                      {/* Follow-up Section */}
                      <div ref={followUpRef} className="mt-16 pt-12 border-t border-slate-100 space-y-8">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                          <div className="space-y-1">
                            <h4 className="font-black text-slate-900 uppercase tracking-tight text-lg">¿Cómo deseas continuar?</h4>
                            <p className="text-sm text-slate-500 font-medium italic">Puedes preguntar dudas sobre la retroalimentación, añadir una segunda parte de tu texto o reescribir un fragmento.</p>
                          </div>
                          <div className="flex items-center gap-2 text-[#ee3124] bg-red-50 px-4 py-2 rounded-xl border border-red-100">
                            <Sparkles className="w-4 h-4" />
                            <span className="text-[10px] font-black uppercase tracking-widest">Chat con el Tutor</span>
                          </div>
                        </div>

                        <div className="relative group">
                          <textarea
                            value={followUpText}
                            onChange={(e) => setFollowUpText(e.target.value)}
                            placeholder="Escribe aquí tu duda o la continuación de tu texto..."
                            className="w-full min-h-[150px] bg-slate-50 rounded-2xl p-6 text-slate-700 leading-relaxed border-2 border-slate-100 focus:border-[#ee3124]/20 focus:bg-white outline-none transition-all resize-none font-medium placeholder:text-slate-300 shadow-sm"
                          />
                          <div className="absolute bottom-4 right-4">
                            <button
                              onClick={handleFollowUp}
                              disabled={isLoading || !followUpText.trim()}
                              className={`
                                flex items-center gap-2 px-6 py-3 rounded-xl font-black uppercase tracking-widest text-[10px] transition-all
                                ${isLoading || !followUpText.trim()
                                  ? 'bg-slate-100 text-slate-400'
                                  : 'bg-slate-900 text-white hover:bg-[#ee3124] shadow-lg shadow-black/10'}
                              `}
                            >
                              {isLoading ? (
                                <>
                                  <RotateCcw className="w-3 h-3 animate-spin" />
                                  Procesando...
                                </>
                              ) : (
                                <>
                                  Enviar al Tutor
                                  <Send className="w-3 h-3" />
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Footer */}
      <footer className="mt-32 bg-slate-900 text-white py-24 border-t-8 border-[#ee3124]">
        <div className="max-w-5xl mx-auto px-6 space-y-16">
          <div className="text-center space-y-6">
            <div className="space-y-1">
              <span className="font-black text-2xl tracking-tighter uppercase block opacity-80">Instituto Técnico Industrial</span>
              <span className="font-black text-4xl md:text-5xl tracking-tighter uppercase text-[#ee3124] block leading-none">Pascual Bravo</span>
            </div>
            
            <div className="inline-block border-y border-slate-800 py-4 px-8">
              <p className="text-sm md:text-base font-black italic uppercase tracking-[0.2em] text-[#ee3124]">
                "Pascualino un día, pascualino toda la vida"
              </p>
            </div>

            <p className="text-xs text-slate-500 font-bold uppercase tracking-[0.3em]">
              © 2026 Medellín, Antioquia • Formando técnicos de talla mundial
            </p>
          </div>
          
          <div className="flex flex-col md:flex-row justify-center items-center gap-6 pt-8 border-t border-slate-800/50">
            <a 
              href="https://tecnicopascualbravo.edu.co/" 
              target="_blank" 
              rel="noreferrer"
              className="w-full md:w-auto group flex items-center gap-4 bg-slate-800/50 hover:bg-[#ee3124] px-8 py-4 rounded-2xl transition-all shadow-xl border border-slate-800 hover:border-[#ee3124]"
            >
              <div className="text-left md:text-right">
                <p className="text-[10px] font-black uppercase tracking-widest text-[#ee3124] group-hover:text-white">Portal Oficial</p>
                <p className="text-sm font-black uppercase tracking-tight">Pascual Bravo</p>
              </div>
              <ExternalLink className="w-5 h-5 text-[#ee3124] group-hover:text-white group-hover:translate-x-1 transition-transform" />
            </a>

            <a 
              href="https://socialesitipb.blogspot.com/" 
              target="_blank" 
              rel="noreferrer"
              className="w-full md:w-auto group flex items-center gap-4 bg-slate-800/50 hover:bg-[#ee3124] px-8 py-4 rounded-2xl transition-all shadow-xl border border-slate-800 hover:border-[#ee3124]"
            >
              <div className="text-left md:text-right">
                <p className="text-[10px] font-black uppercase tracking-widest text-[#ee3124] group-hover:text-white">Pensamiento Crítico</p>
                <p className="text-sm font-black uppercase tracking-tight">Blog Ciencias Sociales</p>
              </div>
              <ExternalLink className="w-5 h-5 text-[#ee3124] group-hover:text-white group-hover:translate-x-1 transition-transform" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
