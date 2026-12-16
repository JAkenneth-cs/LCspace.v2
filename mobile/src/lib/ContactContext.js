import { createContext, useContext, useState } from 'react'

const ContactCtx = createContext({ contactOpen: false, setContactOpen: () => {} })

export function ContactProvider({ children }) {
  const [contactOpen, setContactOpen] = useState(false)
  return (
    <ContactCtx.Provider value={{ contactOpen, setContactOpen }}>
      {children}
    </ContactCtx.Provider>
  )
}

export const useContact = () => useContext(ContactCtx)
