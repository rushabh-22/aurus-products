import { useState, useCallback, useRef, useEffect } from 'react';

export const useDraggableResizable = (initialSize = { width: 800, height: 600, x: 0, y: 0 }) => {
    const [position, setPosition] = useState({ x: initialSize.x, y: initialSize.y });
    const [size, setSize] = useState(initialSize);
    const [isDragging, setIsDragging] = useState(false);
    const [isResizing, setIsResizing] = useState(false);
    const [resizeHandle, setResizeHandle] = useState(null);
    const dragRef = useRef(null);
    const resizeRef = useRef(null);
    const modalRef = useRef(null);

    // Center modal on mount and handle window resizing
    useEffect(() => {
        const handleResize = () => {
            const windowWidth = window.innerWidth;
            const windowHeight = window.innerHeight;

            setSize(currentSize => {
                const newWidth = Math.min(currentSize.width, windowWidth);
                const newHeight = Math.min(currentSize.height, windowHeight);

                setPosition(currentPosition => {
                    // Center if it's the initial render (or near initial position)
                    if (modalRef.current && !modalRef.current.style.left) {
                        return {
                            x: (windowWidth - newWidth) / 2,
                            y: (windowHeight - newHeight) / 2,
                        };
                    }

                    const newX = Math.min(currentPosition.x, windowWidth - newWidth);
                    const newY = Math.min(currentPosition.y, windowHeight - newHeight);

                    return { x: Math.max(0, newX), y: Math.max(0, newY) };
                });

                return { width: newWidth, height: newHeight };
            });
        };

        handleResize(); // Initial call to center and size the modal correctly
        window.addEventListener('resize', handleResize);

        return () => window.removeEventListener('resize', handleResize);
    }, []);

    // Drag functionality
    const handleMouseDown = useCallback((e) => {
        if (e.target.closest('.resize-handle')) return;

        setIsDragging(true);
        dragRef.current = {
            startX: e.clientX - position.x,
            startY: e.clientY - position.y
        };
        e.preventDefault();
    }, [position]);

    const handleMouseMove = useCallback((e) => {
        if (isDragging && dragRef.current) {
            const newX = e.clientX - dragRef.current.startX;
            const newY = e.clientY - dragRef.current.startY;

            // Keep modal within screen bounds
            const maxX = Math.max(0, window.innerWidth - size.width);
            const maxY = Math.max(0, window.innerHeight - size.height);

            setPosition({
                x: Math.max(0, Math.min(newX, maxX)),
                y: Math.max(0, Math.min(newY, maxY))
            });
        }

        if (isResizing && resizeRef.current) {
            const { startX, startY, startWidth, startHeight, startPositionX, startPositionY, handle } = resizeRef.current;
            const deltaX = e.clientX - startX;
            const deltaY = e.clientY - startY;

            let newWidth = startWidth;
            let newHeight = startHeight;
            let newX = startPositionX;
            let newY = startPositionY;

            // Horizontal resizing
            if (handle.includes('e')) {
                newWidth = Math.max(300, startWidth + deltaX);
            }
            if (handle.includes('w')) {
                newWidth = Math.max(300, startWidth - deltaX);
                newX = startPositionX + (startWidth - newWidth);
            }

            // Vertical resizing
            if (handle.includes('s')) {
                newHeight = Math.max(200, startHeight + deltaY);
            }
            if (handle.includes('n')) {
                newHeight = Math.max(200, startHeight - deltaY);
                newY = startPositionY + (startHeight - newHeight);
            }

            setSize({ width: newWidth, height: newHeight });
            setPosition({ x: newX, y: newY });
        }
    }, [isDragging, isResizing, position, size]);

    const handleMouseUp = useCallback(() => {
        setIsDragging(false);
        setIsResizing(false);
        setResizeHandle(null);
        dragRef.current = null;
        resizeRef.current = null;
    }, []);

    const handleResizeStart = useCallback((e, handle) => {
        setIsResizing(true);
        setResizeHandle(handle);
        resizeRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            startWidth: size.width,
            startHeight: size.height,
            startPositionX: position.x,
            startPositionY: position.y,
            handle
        };
        e.preventDefault();
        e.stopPropagation();
    }, [size, position]);

    // Global mouse events
    useEffect(() => {
        if (isDragging || isResizing) {
            document.addEventListener('mousemove', handleMouseMove);
            document.addEventListener('mouseup', handleMouseUp);
            document.body.style.userSelect = 'none';
            document.body.style.cursor = isDragging ? 'grabbing' : 'auto';

            return () => {
                document.removeEventListener('mousemove', handleMouseMove);
                document.removeEventListener('mouseup', handleMouseUp);
                document.body.style.userSelect = '';
                document.body.style.cursor = '';
            };
        }
    }, [isDragging, isResizing, handleMouseMove, handleMouseUp]);

    const modalStyle = {
        position: 'fixed',
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${size.width}px`,
        height: `${size.height}px`,
        transform: 'none',
        cursor: isDragging ? 'grabbing' : 'default',
        zIndex: 50
    };

    const headerStyle = {
        cursor: isDragging ? 'grabbing' : 'grab'
    };

    return {
        modalRef,
        modalStyle,
        headerStyle,
        handleMouseDown,
        handleResizeStart,
        position,
        size,
        isDragging,
        isResizing
    };
}; 