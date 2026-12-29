'use client'

import { clsx } from "clsx";
import { useState } from "react";
import { useSlidingPill } from "../../hooks/useMotion";
import { SlidingPill } from "../SegmentedControl/SlidingPill";

export function Tabs({
  tabs,
  defaultTab,
  onChange,
  className,
  tabsClassName,
  contentClassName,
  variant = "default",
  showBadges = false,
  ...props
}) {
  const [activeTab, setActiveTab] = useState(defaultTab || tabs[0]?.id);

  const pill = useSlidingPill(activeTab, variant === "modern" || variant === "glass");

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    if (onChange) onChange(tabId);
  };

  const variants = {
    default: {
      tabs: "border-b border-line",
      tab: "border-b-2 border-transparent hover:text-ink",
      activeTab: "border-accent text-ink",
    },
    pills: {
      tabs: "",
      tab: "rounded-pill px-3 hover:bg-canvas-2",
      activeTab: "bg-white text-ink shadow-card",
    },
    modern: {
      tabs: "gap-2",
      tab: "bg-white text-ink-2 hover:text-ink",
      activeTab: "bg-ink text-white",
    },
    glass: {
      tabs: "gap-2 bg-canvas-2 rounded-pill p-1.5",
      tab: "bg-transparent text-ink-2 hover:text-ink",
      activeTab: "bg-white text-ink shadow-card",
    },
  };

  const currentVariant = variants[variant] || variants.default;

  // Modern/Glass variants render differently
  if (variant === "modern" || variant === "glass") {
    return (
      <div className={clsx("w-full", className)} {...props}>
        {/* Tab Headers with Badge Support */}
        <div ref={pill.trackRef} className={clsx("relative flex items-center overflow-x-auto", currentVariant.tabs, tabsClassName)}>
          <SlidingPill pill={pill} className={variant === "modern" ? "bg-ink" : "bg-white shadow-card"} />
          {tabs.map((tab) => (
            <button
              key={tab.id}
              data-active={activeTab === tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={clsx(
                "relative flex items-center px-4 py-2.5 rounded-pill text-sm font-medium transition-colors duration-200 whitespace-nowrap",
                currentVariant.tab,
                activeTab === tab.id
                  ? pill.ready
                    ? variant === "modern" ? "!bg-transparent !text-white" : "!text-ink"
                    : currentVariant.activeTab
                  : ""
              )}
            >
              <span>{tab.label}</span>
              {showBadges && tab.badge !== undefined && (
                <span
                  className={clsx(
                    "ml-2 px-2 py-0.5 text-xs font-medium rounded-full transition-all duration-300",
                    activeTab === tab.id
                      ? "bg-white/20 text-current"
                      : "bg-canvas-2 text-ink-2"
                  )}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {!showBadges && (
          <div key={activeTab} className={clsx("fudge-rise mt-6", contentClassName)}>
            {tabs.find((tab) => tab.id === activeTab)?.content}
          </div>
        )}
      </div>
    );
  }

  // Default and Pills variants (original behavior)
  return (
    <div className={clsx("w-full", className)} {...props}>
      {/* Tab Headers */}
      <div
        className={clsx("flex space-x-8", currentVariant.tabs, tabsClassName)}
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => handleTabChange(tab.id)}
            className={clsx(
              "py-2 px-1 text-sm font-medium transition-colors duration-200",
              currentVariant.tab,
              activeTab === tab.id ? currentVariant.activeTab : "text-ink-2"
            )}
          >
            {tab.label}
            {showBadges && tab.badge !== undefined && (
              <span className="ml-2 px-2 py-1 text-xs font-semibold rounded-full bg-canvas-2 text-ink-2">
                {tab.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div key={activeTab} className={clsx("fudge-rise mt-6", contentClassName)}>
        {tabs.find((tab) => tab.id === activeTab)?.content}
      </div>
    </div>
  );
}

export default Tabs;
