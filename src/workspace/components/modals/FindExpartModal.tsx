/* eslint-disable react/react-in-jsx-scope */
import React, { useEffect, useState } from 'react'
import axios from 'axios'
import { useRecoilValue } from 'recoil'
import { UserAtom } from 'atoms/UserAtom'
import PropTypes, { InferProps } from 'prop-types'
import Select from 'react-select'
import { ToastContainer, toast } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import { socket } from '@/lib/app-socket'
import { ChevronDown } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const FindExpartModalProp = {
  author: PropTypes.shape({ image: PropTypes.string, name: PropTypes.string }).isRequired,
  open: PropTypes.bool.isRequired,
  handelClose: PropTypes.func.isRequired,
  orgs: PropTypes.any,
}

const FindExpartModal = ({
  author, open, handelClose, orgs,
}: InferProps<typeof FindExpartModalProp>): JSX.Element => {
  const [screen, setScreen] = React.useState(1)
  const [country, setCountry] = useState('')
  const [countries, setCountries] = useState([])
  const [cities, setCities] = useState([])
  const [categoryValue, setCategoryValue] = React.useState('')
  const [subCategoryValue, setSubCategoryValue] = React.useState('')
  const [city, setCity] = useState('')
  const user = useRecoilValue(UserAtom)
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState<any>(author)
  const [message, setMessage] = React.useState(
    `\nHello [Name], this is ${user?.name ?? active?.name ?? '[Your Name]'}. I'm looking for some assistance with [project or issue]. Given your expertise in [their field], I was hoping you might be available to help or advise. What's the best way to get a few minutes of your time to discuss this?`
  )

  useEffect(() => { setActive(author) }, [author !== null])

  useEffect(() => {
    axios.get(window.location.origin + '/api/getCountries')
      .then((res) => {
        const calculated = res.data.map((c: any) => ({ label: c, value: c }))
        setCountries(calculated)
      })
      .catch((err) => console.log(err))
  }, [])

  useEffect(() => {
    if (country) {
      axios.get(`${window.location.origin}/api/getState?country=${country}`)
        .then((res) => {
          const calculated = res.data.map((s: any) => ({ label: s, value: s }))
          setCities(calculated)
        })
        .catch((err) => console.log(err))
    }
  }, [country])

  const category = [
    { value: 'NGO', label: 'Non-Governmental Organization (NGO)' },
    { value: 'coaching and mentoring', label: 'Coaching and mentoring' },
    { value: 'health', label: 'Health' },
    { value: 'leadership development', label: 'Leadership development' },
    { value: 'law', label: 'Law' },
    { value: 'information technology', label: 'Information technology' },
    { value: 'others', label: 'Others' },
  ]

  const subCategory = [
    { value: 'human right awareness', label: 'Human right awareness' },
    { value: 'social policy', label: 'Social Policy' },
    { value: 'criminal justice', label: 'Criminal Justice' },
    { value: 'human right action', label: 'Human Right Action' },
    { value: 'environment', label: 'Environment' },
    { value: 'health', label: 'Health' },
    { value: 'disability', label: 'Disability' },
    { value: 'equality', label: 'Equality' },
    { value: 'others', label: 'Others' },
  ]

  const handleSubmit = () => {
    if (screen === 1 && categoryValue) {
      setScreen(2)
    }
    if (screen === 2 && categoryValue) {
      setLoading(true)
      socket.emit(
        'find_experts',
        {
          category: categoryValue,
          subCategory: subCategoryValue,
          country,
          city,
          userId: (active as any).id || (active as any)._id,
          message,
        },
        (response: any) => {
          toast.success(response)
          handelClose()
          setScreen(1)
          setCategoryValue('')
          setSubCategoryValue('')
          setLoading(false)
        }
      )
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => { if (!v) handelClose() }}>
        <DialogContent
          className="max-w-lg w-full rounded-xl p-0 gap-0 flex flex-col border-none shadow-2xl"
          style={{ maxHeight: '90vh' }}
          
        >
          <DialogHeader className="px-4 py-3 border-b border-gray-200 flex-shrink-0">
            <DialogTitle>Find An Expert</DialogTitle>
          </DialogHeader>

          <div className="overflow-y-auto flex-1 px-4 py-4" style={{ minHeight: 0 }}>
            {/* Author switcher */}
            {orgs !== null && (
              <div className="p-2 w-full rounded-md mb-3">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <div className="flex items-center gap-2 cursor-pointer">
                      <img src={(active as any)?.image} className="w-10 h-10 rounded-full" alt="" />
                      <div className="text-sm my-auto">{(active as any)?.name}</div>
                      <ChevronDown className="w-4 h-4 text-yellow-500 my-auto" />
                    </div>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56 z-[99999]">
                    <DropdownMenuItem
                      onClick={() => setActive(author)}
                      className="flex items-center gap-3 p-2 cursor-pointer"
                    >
                      <img src={(author as any)?.image} className="w-8 h-8 rounded-full" alt="" />
                      <span className="text-sm">{(author as any)?.name}</span>
                    </DropdownMenuItem>
                    {orgs?.map((org: any, index: number) => (
                      <DropdownMenuItem
                        key={index}
                        onClick={() => setActive(org)}
                        className="flex items-center gap-3 p-2 cursor-pointer"
                      >
                        <img src={org?.image} className="w-8 h-8 rounded-full" alt="" />
                        <span className="text-sm">{org?.name}</span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}

            {screen === 1 ? (
              <div>
                <div className="h-96">
                  <Select
                    className="mb-4"
                    classNamePrefix="select"
                    placeholder="Select Category of Service Provider"
                    onChange={(val: any) => setCategoryValue(val.value)}
                    isClearable
                    isSearchable
                    name="color"
                    options={category}
                  />
                  {categoryValue === 'NGO' && (
                    <Select
                      className="mb-4"
                      classNamePrefix="select"
                      onChange={(val: any) => setSubCategoryValue(val.value)}
                      placeholder="Select Sub-Category of Service Provider"
                      isClearable
                      isSearchable
                      name="color"
                      options={subCategory}
                    />
                  )}
                  <Select
                    className="mb-4"
                    classNamePrefix="select"
                    placeholder="Select Country of Service Provider"
                    isClearable
                    isSearchable
                    name="color"
                    onChange={(val: any) => setCountry(val.value)}
                    options={countries}
                  />
                  <Select
                    className="mb-4"
                    classNamePrefix="select"
                    placeholder="Select City"
                    isClearable
                    isSearchable
                    name="color"
                    onChange={(val: any) => setCity(val.value)}
                    options={cities}
                  />
                  <textarea
                    onChange={(e) => setMessage(e.target.value)}
                    value={message}
                    className="w-full h-32 border border-white bg-gray-100 text-sm"
                    placeholder="Start your complaint..."
                  />
                  <p className="font-bold">
                    Example: For the past 3 weeks I have been very down with sickness with symptoms like voting,
                    headache, fever and fatigue. Please I need your expert advice.
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <div className="text-bold">{categoryValue}</div>
                <div className="mb-6">{subCategoryValue}</div>
                <div>{message}</div>
              </div>
            )}
          </div>

          <DialogFooter className="px-4 py-3 border-t border-gray-200 flex-shrink-0">
            <button
              onClick={handleSubmit}
              className="p-1 bg-warning text-white rounded-sm"
            >
              {screen === 1 ? 'Next' : loading ? 'Loading...' : 'Send Message'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ToastContainer />
    </>
  )
}

export default FindExpartModal
