import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import './ExpandableDescription.css';

/**
 * Compact description container showing a shortened preview by default with a Show More / Show Less toggle.
 * Never mutates or truncates the underlying product description string.
 */
export const ExpandableDescription = ({
  text = '',
  maxLines = 2,
  charThreshold = 85,
  resetKey = '',
  textClassName = '',
  children = null
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const textRef = useRef(null);

  useEffect(() => {
    setIsExpanded(false);
  }, [resetKey, text]);

  useEffect(() => {
    const el = textRef.current;
    if (!el || isExpanded) return;

    const checkOverflow = () => {
      if (!el) return;
      setIsOverflowing(el.scrollHeight > el.clientHeight + 1);
    };

    checkOverflow();
    window.addEventListener('resize', checkOverflow);
    return () => window.removeEventListener('resize', checkOverflow);
  }, [text, isExpanded, maxLines]);

  const hasExtraContent = Boolean(children);
  const needsToggle = hasExtraContent || isOverflowing || String(text || '').trim().length > charThreshold;

  const handleToggle = (e) => {
    e.stopPropagation();
    setIsExpanded(prev => !prev);
  };

  return (
    <div className="expandable-desc-container">
      {text && (
        <p
          ref={textRef}
          className={`expandable-desc-text ${!isExpanded && needsToggle ? 'collapsed' : 'expanded'} ${textClassName}`.trim()}
          style={!isExpanded && needsToggle ? { '--desc-lines': maxLines } : undefined}
        >
          {text}
        </p>
      )}

      {isExpanded && children && (
        <div className="expandable-desc-extra">
          {children}
        </div>
      )}

      {needsToggle && (
        <button
          type="button"
          className="expandable-desc-toggle-btn"
          onClick={handleToggle}
          aria-expanded={isExpanded}
        >
          <span>{isExpanded ? 'Show Less' : 'Show More'}</span>
          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      )}
    </div>
  );
};
