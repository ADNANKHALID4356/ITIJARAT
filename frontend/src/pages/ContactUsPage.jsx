import { useState, useEffect, useCallback, memo } from "react";
import { Link, useLocation } from "react-router-dom";
import { contactAPI } from '../services/contactAPI';
import { useSiteSettings } from '../contexts/SiteSettingsContext';

// Validation utilities - optimized with memoization
const validateEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

// Phone number validation function
const validatePhone = (phone) => {
  // Remove all non-digit characters except +
  const cleanPhone = phone.replace(/[^\d+]/g, '');
  
  // Check for various valid formats:
  // 1. Pakistani numbers starting with +92: +92xxxxxxxxxx (13 digits total)
  // 2. Pakistani numbers starting with 0: 0xxxxxxxxxx (11 digits)
  // 3. International numbers: +countrycode + number (7-15 digits after +)
  // 4. Local numbers: xxxxxxxxxx (10-15 digits)
  
  if (cleanPhone.match(/^\+92\d{10}$/)) {
    return true;
  }
  
  if (cleanPhone.match(/^0\d{10}$/)) {
    return true;
  }
  
  if (cleanPhone.match(/^\+\d{7,15}$/)) {
    return true;
  }
  
  if (cleanPhone.match(/^\d{10,15}$/)) {
    return true;
  }
  
  return false;
};

// API submission
const submitContactForm = async (formData) => {
  try {
    const response = await contactAPI.submitContact(formData);
    return response.data;
  } catch (error) {
    console.error('Contact form submission error:', error);
    const errorMessage = error.response?.data?.message || 'Failed to send message. Please try again.';
    throw new Error(errorMessage);
  }
};

// FormField component
const FormField = memo(({ label, name, type = "text", required = false, error, placeholder, children, value, onChange, ...props }) => (
  <div className="space-y-1.5 font-body">
    <label htmlFor={name} className="block text-sm font-medium text-[#241A1D]">
      {label}
      {required && <span className="text-[#C43D43] ml-1">*</span>}
    </label>
    {children || (
      <input
        id={name}
        name={name}
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={`w-full border rounded-xl py-2.5 px-3.5 text-[#241A1D] placeholder-[#8B8080] bg-[#FCFAF8] focus:outline-none focus:ring-2 focus:ring-[#5B1830] focus:border-[#5B1830] transition-all text-sm ${
          error ? 'border-[#C43D43] focus:ring-[#C43D43]' : 'border-[#E8DED8] hover:border-[#D8C9C0]'
        }`}
        {...props}
      />
    )}
    {error && (
      <p className="text-[#C43D43] text-xs flex items-center mt-1">
        <svg className="w-4 h-4 mr-1 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        {error}
      </p>
    )}
  </div>
));

const ContactUsPage = () => {
  const { checkout } = useSiteSettings();
  const codEnabled = Boolean(checkout?.cashOnDelivery?.enabled);
  const advanceEnabled = checkout?.advancePayment?.enabled !== false;
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    subject: "",
    message: "",
    inquiryType: "general"
  });
  
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState(null);
  const [submitMessage, setSubmitMessage] = useState("");

  // SEO optimization
  useEffect(() => {
    document.title = "Contact Us - International Tijarat | Customer Support";
    
    const metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      const meta = document.createElement('meta');
      meta.name = 'description';
      meta.content = 'Contact International Tijarat by phone or email for help with orders, payments, returns and business enquiries.';
      document.head.appendChild(meta);
    }
  }, []);

  const handleInputChange = useCallback((e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: "" }));
    }
  }, [errors]);

  const validateForm = useCallback(() => {
    const newErrors = {};

    if (!formData.name.trim()) {
      newErrors.name = "Name is required";
    } else if (formData.name.trim().length < 2) {
      newErrors.name = "Name must be at least 2 characters";
    }

    if (!formData.email.trim()) {
      newErrors.email = "Email is required";
    } else if (!validateEmail(formData.email)) {
      newErrors.email = "Please enter a valid email address";
    }

    if (formData.phone && !validatePhone(formData.phone)) {
      newErrors.phone = "Please enter a valid phone number (Pakistani: +92xxxxxxxxxx or 0xxxxxxxxxx)";
    }

    if (!formData.subject.trim()) {
      newErrors.subject = "Subject is required";
    } else if (formData.subject.trim().length < 5) {
      newErrors.subject = "Subject must be at least 5 characters";
    }

    if (!formData.message.trim()) {
      newErrors.message = "Message is required";
    } else if (formData.message.trim().length < 10) {
      newErrors.message = "Message must be at least 10 characters";
    }

    return newErrors;
  }, [formData]);

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();
    
    const validationErrors = validateForm();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setIsSubmitting(true);
    setSubmitStatus(null);
    setSubmitMessage("");

    try {
      const response = await submitContactForm(formData);
      setSubmitStatus('success');
      setSubmitMessage(response.message || "Your message has been sent successfully! We will get back to you shortly.");
      
      setFormData({
        name: "",
        email: "",
        phone: "",
        subject: "",
        message: "",
        inquiryType: "general"
      });
      setErrors({});
      
    } catch (error) {
      setSubmitStatus('error');
      setSubmitMessage(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }, [formData, validateForm]);

  const ContactCard = ({ icon, title, content, href, linkText }) => (
    <div className="bg-white rounded-2xl p-6 shadow-2xs border border-[#E8DED8] hover:shadow-md hover:border-[#B97855]/50 transition-all font-body">
      <div className="flex items-start space-x-4">
        <div className="flex-shrink-0 w-12 h-12 bg-[#F4E9ED] border border-[#5B1830]/20 rounded-xl flex items-center justify-center">
          {icon}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base sm:text-lg font-semibold text-[#241A1D] mb-1.5 font-display">{title}</h3>
          <p className="text-[#746B6C] text-xs sm:text-sm mb-3 leading-relaxed">{content}</p>
          {href && linkText && (
            <a 
              href={href}
              className="inline-flex items-center text-[#5B1830] hover:text-[#350A1B] font-semibold text-xs sm:text-sm transition-colors cursor-pointer group"
            >
              <span>{linkText}</span>
              <svg className="ml-1 w-4 h-4 transform group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
              </svg>
            </a>
          )}
        </div>
      </div>
    </div>
  );

  const FAQItem = ({ id, question, answer, startOpen }) => {
    const [isOpen, setIsOpen] = useState(startOpen);
    
    return (
      <div id={id} className="scroll-mt-32 border border-[#E8DED8] rounded-xl overflow-hidden bg-white hover:border-[#B97855]/40 transition-colors font-body">
        <button
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          className="w-full px-6 py-4 text-left flex items-center justify-between hover:bg-[#FAF7F3] transition-colors focus:outline-none cursor-pointer"
        >
          <span className="font-semibold text-sm sm:text-base text-[#241A1D] pr-4">{question}</span>
          <svg 
            className={`w-5 h-5 text-[#8B8080] transition-transform duration-200 flex-shrink-0 ${isOpen ? 'rotate-180 text-[#5B1830]' : ''}`} 
            fill="none" 
            stroke="currentColor" 
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {isOpen && (
          <div className="px-6 pb-4 pt-1 border-t border-[#E8DED8]/60 bg-[#FCFAF8]">
            <p className="text-[#746B6C] text-sm leading-relaxed">{answer}</p>
          </div>
        )}
      </div>
    );
  };

  const inquiryTypes = [
    { value: "general", label: "General Inquiry" },
    { value: "support", label: "Customer Support" },
    { value: "business", label: "Business Partnership" },
    { value: "technical", label: "Technical Support" },
    { value: "billing", label: "Billing & Orders" },
    { value: "feedback", label: "Feedback & Suggestions" }
  ];

  const contactMethods = [
    {
      icon: <svg className="w-6 h-6 text-[#5B1830]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
      </svg>,
      title: "Phone Support",
      content: "Speak with our customer service team during business hours.",
      href: "tel:+923005567507",
      linkText: "+92 300 5567507"
    },
    {
      icon: <svg className="w-6 h-6 text-[#5B1830]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 7.89a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>,
      title: "Email Support",
      content: "Send us a detailed message and we'll respond within 24 hours.",
      href: "mailto:support@internationaltijarat.com",
      linkText: "support@internationaltijarat.com"
    },
    {
      icon: <svg className="w-6 h-6 text-[#5B1830]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
      </svg>,
      title: "Track an Order",
      content: "See the status of your order any time with your order number and email.",
      href: "/track-order",
      linkText: "Track your order"
    }
  ];

  // A link such as /contact#faq-returns opens that answer and scrolls to it
  const { hash } = useLocation();
  useEffect(() => {
    const target = hash.startsWith('#faq-') && document.getElementById(hash.slice(1));
    if (!target) return undefined;
    // Pictures above can still be loading: keep the answer in view until the page settles,
    // unless the customer starts scrolling themselves
    const keep = () => target.scrollIntoView({ block: 'start' });
    const resize = new ResizeObserver(keep);
    const stop = () => resize.disconnect();
    keep();
    resize.observe(document.body);
    const timer = setTimeout(stop, 2500);
    window.addEventListener('wheel', stop, { once: true });
    window.addEventListener('touchstart', stop, { once: true });
    return () => { stop(); clearTimeout(timer); window.removeEventListener('wheel', stop); window.removeEventListener('touchstart', stop); };
  }, [hash]);

  const faqs = [
    {
      id: "faq-shipping",
      question: "What are your shipping policies?",
      answer: "Shipping is free on orders of PKR 10,000 or more. Standard shipping takes 3-5 business days within Pakistan; delivery to other countries takes longer. Prices are in Pakistani rupees (PKR). We prepare your order once your payment is confirmed, and we email you when its status changes."
    },
    {
      id: "faq-returns",
      question: "What is your return policy?",
      answer: "Every product can be returned within 30 days of delivery if it is unused and in its original packaging. Open your order (Track an order, or the link in your order email) and choose Request a return. We email you our decision and the next steps. Full details are on our Returns and refunds page (/returns)."
    },
    {
      id: "faq-payment",
      question: "How do I pay?",
      answer: (codEnabled && advanceEnabled ? "At checkout, choose cash on delivery (for addresses in Pakistan) and pay the courier when your order arrives, or pay in advance. "
        : codEnabled ? "You pay in cash on delivery (for addresses in Pakistan): pay the courier when your order arrives."
          : "You pay in advance. ")
        + (advanceEnabled ? "To pay in advance, use EasyPaisa, JazzCash or bank transfer: at checkout you see our account details, make the payment and upload a picture of the receipt. Our team checks the payment, then prepares your order." : "")
    },
    {
      question: "How can I track my order?",
      answer: "We email you when your order status changes. You can also follow your order any time on our Track your order page with your order number and email, or under My orders if you have an account."
    },
    {
      question: "How do I become a business partner?",
      answer: "We welcome business partnerships! Please contact us through the contact options above selecting 'Business Partnership', or email partnerships@internationaltijarat.com with your proposal and company information."
    }
  ];

  return (
    <div className="min-h-screen bg-[#FAF7F3] font-body text-[#241A1D]">
      {/* SEO Structured Data */}
      <script type="application/ld+json">
        {JSON.stringify({
          "@context": "https://schema.org",
          "@type": "ContactPage",
          "name": "Contact Us - International Tijarat",
          "description": "Contact International Tijarat for customer support and business inquiries",
          "mainEntity": {
            "@type": "Organization",
            "name": "International Tijarat",
            "contactPoint": {
              "@type": "ContactPoint",
              "telephone": "+92-300-5567507",
              "contactType": "customer service",
              "email": "support@internationaltijarat.com",
              "availableLanguage": ["English"]
            }
          }
        })}
      </script>

      {/* Header */}
      <div className="bg-white border-b border-[#E8DED8]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <div className="text-center">
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-display font-bold text-[#241A1D]">
              Contact Customer Service
            </h1>
            <p className="mt-3 text-base sm:text-lg text-[#746B6C] max-w-2xl mx-auto font-light">
              We're here to help with any questions about your orders, our products, or our services.
            </p>
          </div>
        </div>
      </div>

      {/* Quick Contact Methods */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
          {contactMethods.map((method, index) => (
            <ContactCard key={index} {...method} />
          ))}
        </div>

        {/* Main Content */}
        <div className="grid lg:grid-cols-3 gap-8">
          {/* Contact Form */}
          <div className="lg:col-span-2">
            <div className="bg-white rounded-2xl shadow-2xs border border-[#E8DED8] p-6 sm:p-8">
              <h2 className="text-xl sm:text-2xl font-display font-bold text-[#241A1D] mb-6">Send us a message</h2>
              
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <FormField
                    label="Full Name"
                    name="name"
                    required
                    placeholder="Enter your full name"
                    error={errors.name}
                    value={formData.name}
                    onChange={handleInputChange}
                  />
                  <FormField
                    label="Email Address"
                    name="email"
                    type="email"
                    required
                    placeholder="Enter your email"
                    error={errors.email}
                    value={formData.email}
                    onChange={handleInputChange}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <FormField
                    label="Phone Number"
                    name="phone"
                    type="tel"
                    placeholder="(Optional) Your phone number"
                    error={errors.phone}
                    value={formData.phone}
                    onChange={handleInputChange}
                  />
                  <FormField
                    label="Inquiry Type"
                    name="inquiryType"
                    error={errors.inquiryType}
                  >
                    <select
                      id="inquiryType"
                      name="inquiryType"
                      value={formData.inquiryType}
                      onChange={handleInputChange}
                      className="w-full border border-[#E8DED8] rounded-xl py-2.5 px-3.5 text-[#241A1D] bg-[#FCFAF8] focus:outline-none focus:ring-2 focus:ring-[#5B1830] focus:border-[#5B1830] text-sm cursor-pointer"
                    >
                      {inquiryTypes.map((type) => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                  </FormField>
                </div>

                <FormField
                  label="Subject"
                  name="subject"
                  required
                  placeholder="Brief description of your inquiry"
                  error={errors.subject}
                  value={formData.subject}
                  onChange={handleInputChange}
                />

                <FormField
                  label="Message"
                  name="message"
                  required
                  placeholder="Please provide details about your inquiry..."
                  error={errors.message}
                >
                  <textarea
                    id="message"
                    name="message"
                    value={formData.message}
                    onChange={handleInputChange}
                    rows="5"
                    placeholder="Please provide details about your inquiry..."
                    className={`w-full border rounded-xl py-2.5 px-3.5 text-[#241A1D] placeholder-[#8B8080] bg-[#FCFAF8] focus:outline-none focus:ring-2 focus:ring-[#5B1830] focus:border-[#5B1830] resize-none text-sm ${
                      errors.message ? 'border-[#C43D43] focus:ring-[#C43D43]' : 'border-[#E8DED8]'
                    }`}
                  />
                </FormField>

                {/* Submit Status */}
                {submitStatus && (
                  <div className={`p-4 rounded-xl flex items-start ${
                    submitStatus === 'success' 
                      ? 'bg-[#EAF4EF] border border-[#23845B]/30' 
                      : 'bg-[#FBECEE] border border-[#C43D43]/30'
                  }`}>
                    <svg className={`w-5 h-5 mt-0.5 mr-3 flex-shrink-0 ${
                      submitStatus === 'success' ? 'text-[#23845B]' : 'text-[#C43D43]'
                    }`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      {submitStatus === 'success' ? (
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      ) : (
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      )}
                    </svg>
                    <p className={`text-sm ${submitStatus === 'success' ? 'text-[#23845B] font-medium' : 'text-[#C43D43]'}`}>
                      {submitMessage}
                    </p>
                  </div>
                )}

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full bg-[#5B1830] hover:bg-[#350A1B] disabled:bg-[#8B8080] text-white font-medium py-3 px-5 rounded-xl shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-[#5B1830] focus:ring-offset-2 disabled:cursor-not-allowed cursor-pointer font-body text-sm sm:text-base"
                >
                  {isSubmitting ? (
                    <div className="flex items-center justify-center">
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2"></div>
                      Sending message...
                    </div>
                  ) : (
                    "Send Message"
                  )}
                </button>
              </form>
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Business Hours */}
            <div className="bg-white rounded-2xl shadow-2xs border border-[#E8DED8] p-6">
              <h3 className="text-base sm:text-lg font-semibold font-display text-[#241A1D] mb-4 flex items-center">
                <svg className="w-5 h-5 text-[#B97855] mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Business Hours
              </h3>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#746B6C]">Monday - Friday</span>
                  <span className="font-semibold text-[#241A1D]">9:00 AM - 8:00 PM PKT</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#746B6C]">Saturday</span>
                  <span className="font-semibold text-[#241A1D]">10:00 AM - 6:00 PM PKT</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#746B6C]">Sunday</span>
                  <span className="font-semibold text-[#241A1D]">12:00 PM - 5:00 PM PKT</span>
                </div>
              </div>
              <div className="mt-5 p-3.5 bg-[#F4E9ED] border border-[#5B1830]/20 rounded-xl">
                <p className="text-[#5B1830] text-xs sm:text-sm font-medium flex items-start">
                  <svg className="w-4 h-4 mr-2 mt-0.5 flex-shrink-0 text-[#5B1830]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Messages sent outside business hours are answered on the next working day
                </p>
              </div>
            </div>

            {/* Quick answers: links to the real policies, no unverifiable numbers */}
            <div className="bg-white rounded-2xl shadow-2xs border border-[#E8DED8] p-6">
              <h3 className="text-base sm:text-lg font-semibold font-display text-[#241A1D] mb-4">Quick answers</h3>
              <ul className="space-y-1 text-sm">
                {[
                  ['/track-order', 'Where is my order?'],
                  ['/contact#faq-shipping', 'Shipping costs and times'],
                  ['/returns', 'Returns'],
                  ['/contact#faq-payment', 'How to pay']
                ].map(([to, label]) => (
                  <li key={to}>
                    <Link to={to} className="flex items-center justify-between rounded-lg px-2 py-2.5 font-semibold text-[#5B1830] hover:bg-[#FAF7F3]">
                      {label}<span aria-hidden="true">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* FAQ Section */}
        <div className="mt-16">
          <div className="text-center mb-8">
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-[#241A1D] mb-2">Frequently Asked Questions</h2>
            <p className="text-[#746B6C] text-sm max-w-xl mx-auto">
              Find answers to common questions. Can't find what you're looking for? Reach out to our team above.
            </p>
          </div>

          <div className="max-w-3xl mx-auto space-y-3">
            {faqs.map((faq, index) => (
              <FAQItem key={index} id={faq.id} question={faq.question} answer={faq.answer} startOpen={Boolean(faq.id) && hash === `#${faq.id}`} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ContactUsPage;
