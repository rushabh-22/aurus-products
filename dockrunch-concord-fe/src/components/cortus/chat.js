import React, { useState, useEffect, useRef, useCallback } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faBriefcase, faSmile, faLaugh, faUserTie, faTheaterMasks,
    faWindowMinimize, faExpandArrowsAlt, faCompressArrowsAlt, faTimes,
    faServer, faNetworkWired, faShieldAlt, faChartLine, faMicrophone, faPaperPlane,
    faUser // Add faUser to the imports
} from '@fortawesome/free-solid-svg-icons';
import cortusLogo from '@/assets/cortus/cortus-logo.png';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const CortusChat = ({ closeChat, isVisible = false }) => {
    const [messages, setMessages] = useState([
        {
            sender: 'cortus',
            text: '🏠 Hello! I’m Cortus, your AI-powered mortgage assistant. I’ll simplify your loan and document questions—anytime. Just say STOP if you need me quiet.',
            suggestions: [
                '🤖 What is Cortus?',
                '🌐 How to use Cortus?',
                '📊 How to get help?',
                '🏠 How to get started?'
            ]
        }
    ]);
    const [inputValue, setInputValue] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isTyping, setIsTyping] = useState(false);
    const [currentMood, setCurrentMood] = useState('professional');
    const [chatSize, setChatSize] = useState('normal');
    const [isMinimized, setIsMinimized] = useState(false);
    const [isMaximized, setIsMaximized] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const [position, setPosition] = useState({ x: null, y: null });
    const [sessionTime, setSessionTime] = useState(0);
    const [messageCount, setMessageCount] = useState(0);
    const [showEmojiPicker, setShowEmojiPicker] = useState(false);
    const [isVoiceRecording, setIsVoiceRecording] = useState(false);
    const [showVoiceOverlay, setShowVoiceOverlay] = useState(false);

    const messagesEndRef = useRef(null);
    const chatPortalRef = useRef(null);
    const dragInfo = useRef({ offsetX: 0, offsetY: 0 }); // This line was missing

    const handleMouseDown = useCallback((e) => {
        if (e.target.closest('.portal-controls')) return;

        setIsDragging(true);
        const modalRect = chatPortalRef.current.getBoundingClientRect();
        dragInfo.current = {
            offsetX: e.clientX - modalRect.left,
            offsetY: e.clientY - modalRect.top,
        };
        document.body.style.userSelect = 'none';
    }, []);

    const handleMouseUp = useCallback(() => {
        setIsDragging(false);
        document.body.style.userSelect = '';
    }, []);

    const handleMouseMove = useCallback((e) => {
        if (!chatPortalRef.current) return;
        e.preventDefault();

        let newX = e.clientX - dragInfo.current.offsetX;
        let newY = e.clientY - dragInfo.current.offsetY;

        const modalRect = chatPortalRef.current.getBoundingClientRect();
        const maxX = window.innerWidth - modalRect.width;
        const maxY = window.innerHeight - modalRect.height;

        newX = Math.max(0, Math.min(newX, maxX));
        newY = Math.max(0, Math.min(newY, maxY));

        setPosition({ x: newX, y: newY });
    }, []);

    useEffect(() => {
        if (isVisible && position.x === null && chatPortalRef.current) {
            const { offsetWidth, offsetHeight } = chatPortalRef.current;
            setPosition({
                x: (window.innerWidth - offsetWidth) / 2,
                y: (window.innerHeight - offsetHeight) / 2,
            });
        }
    }, [isVisible, position.x]);

    useEffect(() => {
        if (isDragging) {
            document.addEventListener('mousemove', handleMouseMove);
            document.addEventListener('mouseup', handleMouseUp);
        }
        return () => {
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseup', handleMouseUp);
        };
    }, [isDragging, handleMouseMove, handleMouseUp]);

    const modalStyle = position.x !== null ? {
        top: `${position.y}px`,
        left: `${position.x}px`,
        bottom: 'auto',
        right: 'auto',
    } : {};

    // Mood configurations
    const moods = {
        professional: { emoji: '💼', icon: faBriefcase },
        friendly: { emoji: '😊', icon: faSmile },
        playful: { emoji: '🎉', icon: faLaugh },
        stoic: { emoji: '🗿', icon: faUserTie },
        comic: { emoji: '🎭', icon: faTheaterMasks }
    };

    // Quick actions
    const quickActions = [
        { action: 'server-status', icon: faServer, label: 'Server Status', badge: '🖥️' },
        { action: 'network-help', icon: faNetworkWired, label: 'Network', badge: '🌐' },
        { action: 'security', icon: faShieldAlt, label: 'Security', badge: '🔒' },
        { action: 'monitoring', icon: faChartLine, label: 'Monitoring', badge: '📊' }
    ];

    // Emoji data
    const emojiData = {
        recent: ['😊', '👍', '❤️', '😂', '🔥', '💯', '🎉', '👌'],
        smileys: ['😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇'],
        work: ['💼', '📊', '💻', '📈', '📉', '📋', '📌', '📍', '🎯', '💡'],
        objects: ['📱', '💾', '🖥️', '⌨️', '🖱️', '🖨️', '📠', '☎️', '📞', '📟'],
        symbols: ['⚡', '🔥', '💯', '✅', '❌', '⭐', '💫', '🌟', '⚠️', '🚀']
    };

    // Session timer effect
    useEffect(() => {
        if (isVisible && !isMinimized) {
            const timer = setInterval(() => {
                setSessionTime(prev => prev + 1);
            }, 1000);
            return () => clearInterval(timer);
        }
    }, [isVisible, isMinimized]);

    // Format session time
    const formatTime = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    };

    // Scroll to bottom
    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    // Handle input change
    const handleInputChange = (e) => {
        setInputValue(e.target.value);
    };

    // Handle suggestion click
    const handleSuggestionClick = (suggestion) => {
        setInputValue(suggestion.replace(/[🖥️🌐📊🔧]/g, '').trim());
    };

    // Handle quick action click
    const handleQuickAction = (action) => {
        const actionMessages = {
            'server-status': 'Please check the status of our production servers',
            'network-help': 'I need help with network connectivity issues',
            'security': 'Show me security monitoring dashboard',
            'monitoring': 'Display system performance metrics'
        };
        setInputValue(actionMessages[action] || 'Help me with this task');
    };

    // Check answer status (same as before)
    const checkAnswerStatus = async (task_id) => {
        try {
            const token = localStorage.getItem('accessToken');
            const response = await fetch(`/api/cortus/check-answer-status?task_id=${task_id}`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            });
            if (!response.ok) {
                throw new Error('Failed to check answer status');
            }
            const data = await response.json();
            return data;
        } catch (error) {
            console.error(error);
            return null;
        }
    };

    // Handle send message
    const handleSendMessage = async (e) => {
        e.preventDefault();
        if (inputValue.trim() === '' || isLoading) return;

        const userMessage = { sender: 'user', text: inputValue };
        setMessages(prevMessages => [...prevMessages, userMessage]);
        setMessageCount(prev => prev + 1);
        setInputValue('');
        setIsLoading(true);
        setIsTyping(true);

        // Simulate typing delay
        setTimeout(async () => {
            const responseId = Date.now();
            const placeholderMessage = { sender: 'cortus', text: 'Analyzing your request...', id: responseId };
            setMessages(prev => [...prev, placeholderMessage]);
            setIsTyping(false);

            try {
                const token = localStorage.getItem('accessToken');
                const response = await fetch('/api/cortus/answer-question', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({ question: userMessage.text })
                });

                if (!response.ok) {
                    throw new Error('Failed to get response from Cortus');
                }

                const data = await response.json();
                if (data.task_id) {
                    pollAnswerStatus(data.task_id, responseId);
                } else {
                    setMessages(prev => prev.map(m => m.id === responseId
                        ? { ...m, text: data.response || "Sorry, I couldn't get a response." }
                        : m
                    ));
                    setIsLoading(false);
                }
            } catch (error) {
                console.error(error);
                setMessages(prev => prev.map(m => m.id === responseId
                    ? { ...m, text: 'An error occurred while fetching the answer.' }
                    : m
                ));
                setIsLoading(false);
            }
        }, 1500);
    };

    // Poll answer status (same as before but with typing indicator)
    const pollAnswerStatus = async (task_id, messageId) => {
        let taskCompleted = false;
        const pollInterval = 2000;
        const maxAttempts = 30;
        let attempts = 0;

        while (attempts < maxAttempts && !taskCompleted) {
            try {
                const data = await checkAnswerStatus(task_id);

                if (!data) {
                    throw new Error("Status check returned no data.");
                }

                const { state, result, error, status, step, progress } = data;
                const stateStr = (state || '').trim();

                switch (stateStr) {
                    case 'SUCCESS':
                        setMessages(prev => prev.map(m => m.id === messageId ? { ...m, text: result || status } : m));
                        taskCompleted = true;
                        break;
                    case 'FAILURE':
                        setMessages(prev => prev.map(m => m.id === messageId ? { ...m, text: error || status } : m));
                        taskCompleted = true;
                        break;
                    case 'PROGRESS':
                        const progressText = `${step || status} (${progress || 0}%)`;
                        setMessages(prev => prev.map(m => m.id === messageId ? { ...m, text: progressText } : m));
                        break;
                    case 'PENDING':
                        setMessages(prev => prev.map(m => m.id === messageId ? { ...m, text: status || 'Initiating...' } : m));
                        break;
                    default:
                        setMessages(prev => prev.map(m => m.id === messageId ? { ...m, text: `An unknown state was received: ${stateStr}` } : m));
                        taskCompleted = true;
                        break;
                }
            } catch (err) {
                console.error('Polling error:', err);
                setMessages(prev => prev.map(m => m.id === messageId ? { ...m, text: 'An error occurred while checking the status.' } : m));
                taskCompleted = true;
            }

            if (!taskCompleted) {
                attempts++;
                await new Promise(resolve => setTimeout(resolve, pollInterval));
            }
        }

        if (!taskCompleted) {
            setMessages(prev => prev.map(m => m.id === messageId ? { ...m, text: 'The request timed out.' } : m));
        }
        setIsLoading(false);
    };

    // Handle mood change
    const handleMoodChange = (mood) => {
        setCurrentMood(mood);
        // Add mood change animation
        const logoElement = document.querySelector('.cortus-logo');
        if (logoElement) {
            logoElement.classList.add('mood-change');
            setTimeout(() => logoElement.classList.remove('mood-change'), 600);
        }
    };

    // Handle minimize
    const handleMinimize = () => {
        setIsMinimized(!isMinimized);
    };

    // Handle maximize
    const handleMaximize = () => {
        setIsMaximized(!isMaximized);
    };

    // Handle size change
    const handleSizeChange = (size) => {
        setChatSize(size);
        setIsMaximized(size === 'fullscreen');
    };

    // Handle voice recording
    const handleVoiceToggle = () => {
        if (!isVoiceRecording) {
            setIsVoiceRecording(true);
            setShowVoiceOverlay(true);
            // Simulate voice recording
            setTimeout(() => {
                setIsVoiceRecording(false);
                setShowVoiceOverlay(false);
                setInputValue("Transcribed voice message");
            }, 3000);
        } else {
            setIsVoiceRecording(false);
            setShowVoiceOverlay(false);
        }
    };

    // Handle emoji selection
    const handleEmojiSelect = (emoji) => {
        setInputValue(prev => prev + emoji);
        setShowEmojiPicker(false);
    };

    // Generate emotion particles
    const generateEmotionParticles = () => {
        const particles = [];
        for (let i = 0; i < 5; i++) {
            particles.push(
                <div
                    key={i}
                    className="emotion-particle"
                    style={{
                        left: `${Math.random() * 80 + 10}%`,
                        top: `${Math.random() * 80 + 10}%`,
                        animationDelay: `${Math.random() * 0.5}s`
                    }}
                />
            );
        }
        return particles;
    };

    if (!isVisible) return null;

    return (
        <>
            {/* Chat Portal */}
            <div
                ref={chatPortalRef}
                className={`chat-portal ${isVisible ? 'show' : ''} ${isMaximized ? 'maximized' : ''} ${isDragging ? 'dragging' : ''} mood-${currentMood}`}
                style={!isMaximized ? modalStyle : {}}
            >
                {/* Portal Header */}
                <div
                    className="portal-header"
                    onMouseDown={handleMouseDown}
                >
                    <div className="portal-title">
                        <img src={cortusLogo.src} alt="Cortus" className="header-logo cortus-logo" />
                        <div className="title-text">
                            <span className="main-title">Cortus AI</span>
                            <span className="sub-title">Morgage Support</span>
                        </div>
                    </div>
                    <div className="portal-controls">
                        {/* Mood Selector */}
                        <div className="mood-selector">
                            {Object.entries(moods).map(([mood, config]) => (
                                <button
                                    key={mood}
                                    className={`mood-btn ${currentMood === mood ? 'active' : ''}`}
                                    onClick={() => handleMoodChange(mood)}
                                    title={`${mood.charAt(0).toUpperCase() + mood.slice(1)} ${config.emoji}`}
                                >
                                    <FontAwesomeIcon icon={config.icon} />
                                    <span className="mood-emoji">{config.emoji}</span>
                                </button>
                            ))}
                        </div>
                        <div className="control-divider"></div>
                        <button className="minimize-btn" onClick={handleMinimize} title="Minimize">
                            <FontAwesomeIcon icon={faWindowMinimize} />
                        </button>
                        <button className="maximize-btn" onClick={handleMaximize} title="Maximize">
                            <FontAwesomeIcon icon={isMaximized ? faCompressArrowsAlt : faExpandArrowsAlt} />
                        </button>
                        <button className="close-btn" onClick={closeChat} title="Close">
                            <FontAwesomeIcon icon={faTimes} />
                        </button>
                    </div>
                </div>

                {!isMinimized && (
                    <>
                        {/* Status Bar */}
                        <div className="status-bar">
                            <div className="ai-status">
                                <div className="status-indicator active"></div>
                                <span>Cortus Online</span>
                            </div>
                            <div className="conversation-stats">
                                <span>{messageCount} messages</span>
                                <span className="divider">•</span>
                                <span>{formatTime(sessionTime)}</span>
                            </div>
                        </div>

                        {/* Quick Actions Bar */}
                        {/* <div className="quick-actions">
                            {quickActions.map(action => (
                                <button
                                    key={action.action}
                                    className="quick-action"
                                    onClick={() => handleQuickAction(action.action)}
                                >
                                    <FontAwesomeIcon icon={action.icon} />
                                    <span>{action.label}</span>
                                    <div className="action-badge">{action.badge}</div>
                                </button>
                            ))}
                        </div> */}

                        {/* Chat Messages */}
                        <div className="chat-messages">
                            {messages.map((message, index) => (
                                <div key={message.id || index} className={`message ${message.sender === 'user' ? 'user-message' : 'ai-message'}`}>
                                    <div className="message-avatar">
                                        {message.sender === 'user' ? (
                                            <div className="user-avatar">
                                                <FontAwesomeIcon icon={faUser} />
                                            </div>
                                        ) : (
                                            <img src={cortusLogo.src} alt="Cortus" className="avatar-logo" />
                                        )}
                                    </div>
                                    <div className="message-content">
                                        <div className="message-text">
                                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.text}</ReactMarkdown>
                                        </div>
                                        {message.suggestions && (
                                            <div className="message-suggestions">
                                                {message.suggestions.map((suggestion, idx) => (
                                                    <button
                                                        key={idx}
                                                        className="suggestion-btn"
                                                        onClick={() => handleSuggestionClick(suggestion)}
                                                    >
                                                        {suggestion}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                            <div ref={messagesEndRef} />
                        </div>

                        {/* Typing Indicator */}
                        {isTyping && (
                            <div className="typing-indicator show">
                                <div className="typing-avatar">
                                    <img src={cortusLogo.src} alt="Cortus" className="avatar-logo" />
                                </div>
                                <div className="typing-content">
                                    <div className="typing-text">Cortus is analyzing</div>
                                    <div className="typing-dots">
                                        <span></span>
                                        <span></span>
                                        <span></span>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Input Area */}
                        <div className="chat-input-area">
                            <div className="input-container">
                                <button
                                    className={`voice-btn ${isVoiceRecording ? 'recording' : ''}`}
                                    onClick={handleVoiceToggle}
                                    title="Voice Input 🎤"
                                >
                                    <FontAwesomeIcon icon={faMicrophone} />
                                </button>
                                <input
                                    type="text"
                                    className="chat-input"
                                    value={inputValue}
                                    onChange={handleInputChange}
                                    placeholder="Ask Cortus about servers, network, security, or monitoring..."
                                    disabled={isLoading}
                                    onKeyPress={(e) => e.key === 'Enter' && handleSendMessage(e)}
                                />
                                {/* <button
                                    className="emoji-btn"
                                    onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                                    title="Add Emoji 😊"
                                >
                                    <FontAwesomeIcon icon={faSmile} />
                                </button> */}
                                <button
                                    className="send-btn"
                                    onClick={handleSendMessage}
                                    disabled={isLoading || !inputValue.trim()}
                                    title="Send Message"
                                >
                                    <FontAwesomeIcon icon={faPaperPlane} />
                                </button>
                            </div>

                            {/* Emoji Picker */}
                            {showEmojiPicker && (
                                <div className="emoji-picker show">
                                    <div className="emoji-categories">
                                        {Object.keys(emojiData).map(category => (
                                            <button key={category} className="emoji-category">
                                                {emojiData[category][0]}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="emoji-grid">
                                        {emojiData.recent.map((emoji, idx) => (
                                            <button
                                                key={idx}
                                                className="emoji-item"
                                                onClick={() => handleEmojiSelect(emoji)}
                                            >
                                                {emoji}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>

            {/* Voice Recognition Overlay */}
            {showVoiceOverlay && (
                <div className="voice-overlay show">
                    <div className="voice-content">
                        <div className="voice-animation">
                            <img src={cortusLogo.src} alt="Cortus" className="voice-logo" />
                            <div className="voice-waves">
                                <div className="voice-wave"></div>
                                <div className="voice-wave"></div>
                                <div className="voice-wave"></div>
                            </div>
                        </div>
                        <p className="voice-text">🎤 Cortus is listening...</p>
                        <button className="voice-stop" onClick={handleVoiceToggle}>
                            Stop Recording
                        </button>
                    </div>
                </div>
            )}
        </>
    );
};

export default CortusChat;
